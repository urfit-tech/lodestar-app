import { gql, useQuery } from '@apollo/client'
import { AttachmentIcon, CheckIcon, Icon, SearchIcon } from '@chakra-ui/icons'
import { Box, Flex, Input, InputGroup, InputRightElement, Select } from '@chakra-ui/react'
import { Card } from 'antd'
import { useAppTheme } from 'lodestar-app-element/src/contexts/AppThemeContext'
import { useAuth } from 'lodestar-app-element/src/contexts/AuthContext'
import moment from 'moment-timezone'
import { flatten, sum } from 'ramda'
import React, { Fragment, useContext, useEffect, useRef, useState } from 'react'
import { AiOutlineCalendar, AiOutlineFileText, AiOutlineInteraction, AiOutlineVideoCamera } from 'react-icons/ai'
import { useIntl } from 'react-intl'
import { useHistory, useParams } from 'react-router-dom'
import styled from 'styled-components'
import { StringParam, useQueryParam } from 'use-query-params'
import AudioPlayerContext from '../../contexts/AudioPlayerContext'
import { ProgressContext } from '../../contexts/ProgressContext'
import hasura from '../../hasura'
import { dateFormatter, durationFormatter, rgba } from '../../helpers'
import { commonMessages } from '../../helpers/translation'
import { useSpecifyExamExercise } from '../../hooks/exam'
import { useProgramContentBody, useProgramContentEnrollment, useProgramContentMaterial } from '../../hooks/program'
import { MicrophoneIcon } from '../../images'
import { ReactComponent as LockIcon } from '../../images/icon-lock.svg'
import { ReactComponent as PracticeIcon } from '../../images/practice-icon.svg'
import { ReactComponent as QuizIcon } from '../../images/quiz.svg'
import { Book } from '../../types/epub'
import {
  DisplayMode,
  DisplayModeEnum,
  Program,
  ProgramContent,
  ProgramContentMaterial,
  ProgramContentSection,
} from '../../types/program'
import { getChapter } from './ProgramContentEbookReader'
import { INTERACTIVE_CONTENT_TYPE } from './ProgramContentInteractiveBlock'
import programMessages from './translation'

const StyledIcon = styled(Icon)`
  font-size: 16px;
`
const StyledHead = styled.div`
  padding: 1.25rem;
`
const StyledSelectBlock = styled.div`
  .ant-select-selection--single {
    height: 32px;
  }
  .ant-select-selection-selected-value {
    padding-right: 0.5rem;
    font-size: 14px;
  }
  .ant-select-selection__rendered {
    line-height: 32px;
  }
`
const StyledContentSection = styled.div`
  border-top: 1px solid #ececec;
`
const StyledContentSectionTitle = styled.div`
  padding: 1.25rem;
  padding-right: 0.75rem;
  font-size: 16px;
  font-weight: bold;
  cursor: pointer;
`
const StyledContentSectionBody = styled.div<{ active?: boolean }>`
  overflow: hidden;
  height: ${props => (props.active ? '100%' : '0')};
  /* not working */
  /* transition: all 0.3s ease-out; */
`
const StyledProgressLabel = styled.span<{ active?: boolean }>`
  padding: 0 0.5rem;
  border-radius: 11px;
  background-color: ${props => (props.active ? rgba(props.theme['@primary-color'], 0.1) : 'var(--gray-lighter)')};
  color: ${props => (props.active ? props.theme['@primary-color'] : 'var(--gray-dark)')};
  font-size: 12px;
  font-weight: normal;
  letter-spacing: 0.6px;
  line-height: 22px;
`
const StyledItemTitle = styled.div`
  color: #585858;
  font-size: 14px;
`
const StyledIconWrapper = styled.div`
  position: absolute;
  top: 16px;
  right: 12px;
  width: 20px;
  height: 20px;
  border: 1px solid transparent;
  border-radius: 50%;
  text-align: center;
  font-size: 10px;
  line-height: 20px;
`
const StyledItem = styled.div`
  position: relative;
  padding: 0.75rem 2rem;
  padding-right: 4rem;
  color: #9b9b9b;
  font-size: 12px;
  cursor: pointer;

  &.active {
    background: ${props => rgba(props.theme['@primary-color'], 0.1)};
    color: ${props => props.theme['@primary-color']};
    & ${StyledItemTitle} {
      color: ${props => props.theme['@primary-color']};
    }
  }
  &.unread ${StyledIconWrapper} {
    border-color: #cdcdcd;
    color: transparent;
  }
  &.half ${StyledIconWrapper} {
    background: #cdcdcd;
    color: #9b9b9b;
  }
  &.done ${StyledIconWrapper} {
    background: ${props => props.theme['@primary-color']};
    color: white;
  }
  &.lock {
    opacity: 0.4;
    color: var(--gray-darker);
  }
`

const doEbookSearch = async (q: string, book: Book | null) => {
  if (!book) return []
  const allPromise: any[] = []

  book.spine.each(async (item: any) => {
    allPromise.push(item.load(book.load.bind(book)).then(item.find.bind(item, q)).finally(item.unload.bind(item)))
  })

  return Promise.all(allPromise).then(results => Promise.resolve(([] as any).concat.apply([], results)))
}

const isSafari = /Safari/.test(navigator.userAgent)

const ProgramContentMenu: React.FC<{
  isScrollToTop?: boolean
  program: Program & {
    contentSections: (ProgramContentSection & {
      contents: ProgramContent[]
    })[]
  }
  menuStatus?: 'search' | 'list' | null
  ebookCurrentToc?: string | null
  ebookLocation?: string | number
  ebook?: Book | null
  onEbookLocationChange?: (location: string | number) => void
  onSelect?: (programContentId: string | undefined) => void
}> = ({
  program,
  onSelect,
  isScrollToTop,
  menuStatus,
  ebookCurrentToc,
  ebookLocation,
  onEbookLocationChange,
  ebook,
}) => {
  const { formatMessage } = useIntl()
  const [sortBy, setSortBy] = useState<'section' | 'date'>('section')
  const [searchText, setSearchText] = useState<string>('')
  const [ebookSearchResults, setEbookSearchResults] = useState<{ toc: string; cfi: string; excerpt: string }[]>([])
  const { visible } = useContext(AudioPlayerContext)
  const { programContentMaterials, loadingProgramContentMaterials } = useProgramContentMaterial(program.id)
  const { programContentEnrollment, loadingProgramContentEnrollment } = useProgramContentEnrollment(program.id)

  const programContents = program.contentSections.map(v => v.contents).flat()
  const handleSearch = async (searchText: string) => {
    if (!searchText || !ebook) return
    const res = (await doEbookSearch(searchText, ebook)) as { cfi: string; excerpt: string }[]
    const resWithToc = res?.map(r => {
      const section = ebook.spine.get(r.cfi)
      return { ...r, toc: getChapter(ebook, section.href) }
    })
    setEbookSearchResults(resWithToc)
  }

  const HightLightText: React.FC<{ text: string; highlight: string }> = ({ text, highlight }) => {
    const theme = useAppTheme()
    const parts = text.split(new RegExp(`(${highlight})`, 'gi'))
    return (
      <Box>
        {parts.map((part, i) =>
          part.toLowerCase() === highlight.toLowerCase() ? (
            <Box as="span" key={i} color={theme.colors.primary[500]}>
              {part}
            </Box>
          ) : (
            part
          ),
        )}
      </Box>
    )
  }

  return (
    <Box height={{ base: `${!!isSafari ? '90vh' : '100vh'}`, md: '90vh' }}>
      <Box
        background="white"
        fontSize="14px"
        height={{
          base: `${!!visible ? '80%' : !!visible && !!isSafari ? '70%' : !!isSafari ? '85%' : '100%'}`,
          md: `${visible ? '90%' : '100%'}`,
        }}
        overflowY="scroll"
      >
        {menuStatus === 'search' ? (
          <Box p="1rem 1.5rem" borderTop="1px solid #ececec">
            <Flex justifyContent="center" mb="1rem">
              <InputGroup>
                <Input
                  type="text"
                  borderRadius="22px"
                  placeholder={formatMessage(programMessages.ProgramContentMenu.searchInputPlaceholder)}
                  value={searchText || ''}
                  onChange={e => {
                    setSearchText(e.target.value)
                    setEbookSearchResults([])
                  }}
                  onKeyPress={e => e.key === 'Enter' && handleSearch(searchText)}
                />
                <InputRightElement>
                  <Icon as={SearchIcon} onClick={() => handleSearch(searchText)} />
                </InputRightElement>
              </InputGroup>
            </Flex>
            <Flex color="#9b9b9b" fontSize="14px">
              <Box mr="0.75rem">{formatMessage(programMessages.ProgramContentMenu.searchText, { searchText })}</Box>
              <Box>
                {formatMessage(programMessages.ProgramContentMenu.searchResultCount, {
                  count: ebookSearchResults.length,
                })}
              </Box>
            </Flex>

            <Box>
              {searchText &&
                ebookSearchResults.map(searchResult => (
                  <Box
                    borderBottom="1px solid #ececec"
                    p="1.5rem 0 1rem 0"
                    cursor="pointer"
                    onClick={() => {
                      onEbookLocationChange?.(searchResult.cfi)
                    }}
                  >
                    <Box mb="0.5rem" fontSize="16px" lineHeight="24px" color="#585858" fontWeight="500">
                      <HightLightText text={searchResult.excerpt} highlight={searchText} />
                    </Box>
                    <Box fontSize="14px" color="#9b9b9b" fontWeight="500">
                      {searchResult.toc}
                    </Box>
                  </Box>
                ))}
            </Box>
          </Box>
        ) : (
          <>
            <StyledHead className="d-flex justify-content-between align-items-center">
              <span>{formatMessage(programMessages.ProgramContentMenu.programList)}</span>
              <StyledSelectBlock>
                <Select size="default" value={sortBy} onChange={e => setSortBy(e.target.value as 'section' | 'date')}>
                  <option value="section">{formatMessage(programMessages.ProgramContentMenu.unit)}</option>
                  <option value="date">{formatMessage(programMessages.ProgramContentMenu.time)}</option>
                </Select>
              </StyledSelectBlock>
            </StyledHead>

            {programContents.length === 0 ? (
              <EmptyMenu />
            ) : sortBy === 'section' ? (
              <ProgramContentSectionMenu
                isScrollToTop={isScrollToTop}
                program={program}
                programContentMaterials={programContentMaterials}
                loadingProgramContentMaterials={loadingProgramContentMaterials}
                programContentEnrollment={programContentEnrollment}
                loadingProgramContentEnrollment={loadingProgramContentEnrollment}
                onSelect={onSelect}
                ebookCurrentToc={ebookCurrentToc}
                ebookLocation={ebookLocation}
                onEbookLocationChange={onEbookLocationChange}
              />
            ) : sortBy === 'date' ? (
              <ProgramContentDateMenu
                program={program}
                onSelect={onSelect}
                programContentMaterials={programContentMaterials}
                loadingProgramContentMaterials={loadingProgramContentMaterials}
                ebookCurrentToc={ebookCurrentToc}
                ebookLocation={ebookLocation}
                onEbookLocationChange={onEbookLocationChange}
              />
            ) : null}
          </>
        )}
      </Box>
    </Box>
  )
}

const ProgramContentSectionMenu: React.FC<{
  program: Program & {
    contentSections: (ProgramContentSection & {
      contents: ProgramContent[]
    })[]
  }
  programContentEnrollment: { contentId: string; displayMode: DisplayMode }[]
  loadingProgramContentMaterials: boolean
  programContentMaterials: ProgramContentMaterial[]
  loadingProgramContentEnrollment: boolean
  isScrollToTop?: boolean
  onSelect?: (programContentId: string) => void
  ebookCurrentToc?: string | null
  ebookLocation?: string | number
  onEbookLocationChange?: (location: string | number) => void
}> = ({
  program,
  programContentMaterials,
  loadingProgramContentMaterials,
  programContentEnrollment,
  loadingProgramContentEnrollment,
  isScrollToTop,
  onSelect,
  ebookCurrentToc,
  ebookLocation,
  onEbookLocationChange,
}) => {
  const { programContentId } = useParams<{ programContentId?: string }>()

  return (
    <>
      {program.contentSections.map((contentSection, i) => (
        <ContentSection
          key={contentSection.id}
          isScrollToTop={isScrollToTop}
          defaultCollapse={
            programContentId ? contentSection.contents.some(content => content.id === programContentId) : i === 0
          }
          programContentSection={contentSection}
          loadingProgramContentEnrollment={loadingProgramContentEnrollment}
          onSelect={onSelect}
          programContentMaterials={programContentMaterials}
          loadingProgramContentMaterials={loadingProgramContentMaterials}
          programContentEnrollment={programContentEnrollment}
          ebookCurrentToc={ebookCurrentToc}
          ebookLocation={ebookLocation}
          onEbookLocationChange={onEbookLocationChange}
        />
      ))}
    </>
  )
}

const ContentSection: React.FC<{
  programContentSection: ProgramContentSection & {
    contents: ProgramContent[]
  }
  loadingProgramContentMaterials: boolean
  programContentMaterials: ProgramContentMaterial[]
  programContentEnrollment: { contentId: string; displayMode: DisplayMode }[]
  loadingProgramContentEnrollment: boolean
  isScrollToTop?: boolean
  defaultCollapse?: boolean
  onSelect?: (programContentId: string) => void
  ebookCurrentToc?: string | null
  ebookLocation?: string | number
  onEbookLocationChange?: (location: string | number) => void
}> = ({
  programContentSection,
  loadingProgramContentEnrollment,
  defaultCollapse,
  isScrollToTop,
  loadingProgramContentMaterials,
  programContentMaterials,
  programContentEnrollment,
  onSelect,
  ebookCurrentToc,
  ebookLocation,
  onEbookLocationChange,
}) => {
  const programContentProgress = useProgramContentProgress()
  const [isCollapse, setIsCollapse] = useState(defaultCollapse)
  const { programContentId: currentProgramContentId } = useParams<{
    programContentId?: string
  }>()
  const [exerciseId] = useQueryParam('exerciseId', StringParam)
  const { specifyExamExercise } = useSpecifyExamExercise(exerciseId || '')

  const contentProgress =
    programContentProgress?.filter(progress => progress.programContentSectionId === programContentSection.id) || []

  const sectionProgress =
    contentProgress.length > 0
      ? Math.floor(
          (sum(
            contentProgress.map(cp => {
              if (exerciseId && specifyExamExercise.programContentId === cp.programContentId) {
                return specifyExamExercise.progress
              } else {
                return cp.progress
              }
            }),
          ) *
            100) /
            contentProgress.length,
        )
      : 0

  return (
    <StyledContentSection key={programContentSection.id}>
      <StyledContentSectionTitle
        className="d-flex justify-content-between align-items-center"
        onClick={() => setIsCollapse(!isCollapse)}
      >
        <span>{programContentSection.title}</span>
        <StyledProgressLabel active={sectionProgress === 100}>{sectionProgress}%</StyledProgressLabel>
      </StyledContentSectionTitle>

      <StyledContentSectionBody active={isCollapse}>
        {programContentSection.contents?.map(programContent => (
          <Fragment key={programContent.id}>
            <SortBySectionItem
              key={programContent.id}
              programContent={programContent}
              isScrollToTop={isScrollToTop}
              onSetIsCollapse={setIsCollapse}
              programContentMaterials={programContentMaterials}
              programContentEnrollment={programContentEnrollment}
              loadingProgramContentMaterials={loadingProgramContentMaterials}
              loadingProgramContentEnrollment={loadingProgramContentEnrollment}
              onClick={() => onSelect?.(programContent.id)}
            />
            {programContent.contentType === 'ebook' &&
            programContent.id === currentProgramContentId &&
            ebookCurrentToc &&
            ebookLocation &&
            onEbookLocationChange ? (
              <EbookSecondaryMenu
                programContentId={programContent.id}
                tocs={programContent.ebook.programContentEbookTocs}
                ebookCurrentToc={ebookCurrentToc}
                ebookLocation={ebookLocation}
                onEbookLocationChange={onEbookLocationChange}
              />
            ) : null}
          </Fragment>
        ))}
      </StyledContentSectionBody>
    </StyledContentSection>
  )
}

const SortBySectionItem: React.FC<{
  programContent: ProgramContent
  loadingProgramContentMaterials: boolean
  programContentMaterials: ProgramContentMaterial[]
  programContentEnrollment: { contentId: string; displayMode: DisplayMode }[]
  loadingProgramContentEnrollment: boolean
  isScrollToTop?: boolean
  onSetIsCollapse?: React.Dispatch<React.SetStateAction<boolean | undefined>>
  onClick?: () => void
}> = ({
  programContent,
  loadingProgramContentEnrollment: loadingEquityProgram,
  loadingProgramContentMaterials,
  programContentMaterials,
  programContentEnrollment,
  isScrollToTop,
  onSetIsCollapse,
  onClick,
}) => {
  const currentRef = useRef<HTMLInputElement>(null)
  const { formatMessage } = useIntl()
  const history = useHistory()
  const { currentMemberId, isAuthenticated } = useAuth()
  const { programId, programContentId } = useParams<{
    programId: string
    programContentId?: string
  }>()
  const [previousPage] = useQueryParam('back', StringParam)
  const [exerciseId] = useQueryParam('exerciseId', StringParam)
  const programContentProgress = useProgramContentProgress()
  const { specifyExamExercise } = useSpecifyExamExercise(exerciseId || '')
  const isEquityProgramContent = programContentEnrollment.some(content => content.contentId === programContent.id)
  const materials = programContentMaterials.filter(material => material.programContentId === programContent.id)

  const FormatProgressStatus = (progress: number) => (progress === 0 ? 'unread' : progress === 1 ? 'done' : 'half')

  const progress = exerciseId
    ? programContentId === specifyExamExercise.programContentId
      ? specifyExamExercise.progress
      : 0
    : programContentProgress?.find(v => v.programContentId === programContent.id)?.progress || 0

  const progressStatus = FormatProgressStatus(progress)

  const isActive = programContent.id === programContentId
  const isTrial = programContent?.displayMode === DisplayModeEnum.trial
  const isLoginTrial = programContent?.displayMode === DisplayModeEnum.loginToTrial
  const isLock = !(isEquityProgramContent || isTrial || (isLoginTrial && Boolean(currentMemberId && isAuthenticated)))

  useEffect(() => {
    if (isActive) {
      onSetIsCollapse?.(true)
    }
  }, [isActive, onSetIsCollapse])

  useEffect(() => {
    isActive && !isScrollToTop && currentRef.current?.scrollIntoView()
  }, [isActive, isScrollToTop])

  return (
    <StyledItem
      id={programContent.id}
      ref={currentRef}
      className={`${progressStatus} ${isActive ? 'active' : isLock ? 'lock' : ''}`}
      onClick={() => {
        onClick?.()
        history.push(
          `/programs/${programId}/contents/${programContent.id}${previousPage ? `?back=${previousPage}` : ''}`,
        )
      }}
    >
      <StyledItemTitle className="mb-2">{programContent.title}</StyledItemTitle>
      {(!isLock || loadingEquityProgram) && (
        <StyledIconWrapper>
          <Icon as={CheckIcon} />
        </StyledIconWrapper>
      )}
      <div className="d-flex">
        <div className="mr-3 d-flex justify-content-center">
          {!loadingEquityProgram && isLock ? (
            <>
              <StyledIcon as={LockIcon} className="mr-2" />
              <span>
                {(programContent.contentType === 'video' || programContent.contentType === 'audio') && (
                  <span>{durationFormatter(programContent.duration)}</span>
                )}
              </span>
            </>
          ) : programContent.contentType === 'video' || programContent.contentType === 'audio' ? (
            <>
              <StyledIcon
                as={programContent.contentType === 'video' ? AiOutlineVideoCamera : MicrophoneIcon}
                className="mr-2"
              />
              <span>
                {durationFormatter(programContent.duration)}
                <span className="ml-2">
                  {moment().isBefore(moment(programContent.publishedAt)) &&
                    `(${moment(programContent.publishedAt).format('MM/DD')} ${formatMessage(
                      commonMessages.text.publish,
                    )})`}
                </span>
              </span>
            </>
          ) : programContent.contentType === 'practice' ? (
            <StyledIcon as={PracticeIcon} className="mr-2" />
          ) : programContent.contentType === INTERACTIVE_CONTENT_TYPE ? (
            <StyledIcon as={AiOutlineInteraction} className="mr-2" />
          ) : programContent.contentType === 'exercise' ? (
            <ExerciseQuestionCount contentBodyId={programContent.contentBodyId} programContent={programContent} />
          ) : (
            <>
              <StyledIcon as={AiOutlineFileText} className="mr-2" />
              <span>
                {moment().isBefore(moment(programContent.publishedAt)) &&
                  `${moment(programContent.publishedAt).format('MM/DD')} ${formatMessage(commonMessages.text.publish)}`}
              </span>
            </>
          )}
        </div>
        {!loadingProgramContentMaterials && materials.length !== 0 && (
          <div>
            <StyledIcon as={AttachmentIcon} className="mr-2" />
            {formatMessage(programMessages.ProgramContentMenu.materialAmount, {
              amount: materials.length,
            })}
          </div>
        )}
      </div>
    </StyledItem>
  )
}

const ProgramContentDateMenu: React.FC<{
  program: Program & {
    contentSections: (ProgramContentSection & {
      contents: ProgramContent[]
    })[]
  }
  loadingProgramContentMaterials: boolean
  programContentMaterials: ProgramContentMaterial[]
  onSelect?: (programContentId: string) => void
  ebookCurrentToc?: string | null
  ebookLocation?: string | number
  onEbookLocationChange?: (location: string | number) => void
}> = ({
  program,
  onSelect,
  loadingProgramContentMaterials,
  programContentMaterials,
  ebookCurrentToc,
  ebookLocation,
  onEbookLocationChange,
}) => {
  const { programContentId: currentProgramContentId } = useParams<{
    programContentId?: string
  }>()
  const programContents = flatten(program.contentSections.map(programContentSection => programContentSection.contents))

  return (
    <div>
      {programContents.map(programContent => (
        <>
          <SortByDateItem
            key={programContent.id}
            programContent={programContent}
            programContentMaterials={programContentMaterials}
            loadingProgramContentMaterials={loadingProgramContentMaterials}
            onClick={() => onSelect && onSelect(programContent.id)}
          />
          {programContent.contentType === 'ebook' &&
          programContent.id === currentProgramContentId &&
          ebookCurrentToc &&
          ebookLocation &&
          onEbookLocationChange ? (
            <EbookSecondaryMenu
              programContentId={programContent.id}
              tocs={programContent.ebook.programContentEbookTocs}
              ebookCurrentToc={ebookCurrentToc}
              ebookLocation={ebookLocation}
              onEbookLocationChange={onEbookLocationChange}
            />
          ) : null}
        </>
      ))}
    </div>
  )
}

const SortByDateItem: React.FC<{
  programContent: ProgramContent
  loadingProgramContentMaterials: boolean
  programContentMaterials: ProgramContentMaterial[]
  onClick?: () => void
}> = ({ programContent, loadingProgramContentMaterials, programContentMaterials, onClick }) => {
  const { formatMessage } = useIntl()
  const history = useHistory()
  const { programId, programContentId } = useParams<{
    programId: string
    programContentId?: string
  }>()
  const [previousPage] = useQueryParam('back', StringParam)
  const [exerciseId] = useQueryParam('exerciseId', StringParam)
  const programContentProgress = useProgramContentProgress()
  const { specifyExamExercise } = useSpecifyExamExercise(exerciseId || '')

  const materials = programContentMaterials.filter(material => material.programContentId === programContent.id)

  const progress = exerciseId
    ? programContentId === specifyExamExercise.programContentId
      ? specifyExamExercise.progress
      : 0
    : programContentProgress?.find(v => v.programContentId === programContent.id)?.progress || 0

  return (
    <StyledItem
      id={programContent.id}
      className={`${progress === 0 ? 'unread' : progress === 1 ? 'done' : 'half'} ${
        programContent.id === programContentId ? 'active' : ''
      }`}
      onClick={() => {
        onClick?.()
        history.push(
          `/programs/${programId}/contents/${programContent.id}${previousPage ? `?back=${previousPage}` : ''}`,
        )
      }}
    >
      <StyledItemTitle className="mb-3">{programContent.title}</StyledItemTitle>

      <StyledIconWrapper>
        <Icon as={CheckIcon} />
      </StyledIconWrapper>

      <div>
        <StyledIcon as={AiOutlineCalendar} className="mr-2" />
        {programContent.publishedAt && dateFormatter(programContent.publishedAt)}
      </div>
      {!loadingProgramContentMaterials && materials.length !== 0 && (
        <div className="mt-2">
          <StyledIcon as={AttachmentIcon} className="mr-2" />
          {formatMessage(programMessages.ProgramContentMenu.materialAmount, {
            amount: materials.length,
          })}
        </div>
      )}
    </StyledItem>
  )
}

const EmptyMenu: React.FC = () => {
  const { formatMessage } = useIntl()
  return (
    <Card style={{ textAlign: 'center', color: '#9b9b9b' }}>
      {formatMessage(programMessages.ProgramContentMenu.noNewContent)}
    </Card>
  )
}

const ExerciseQuestionCount: React.FC<{ contentBodyId: string; programContent: ProgramContent }> = ({
  contentBodyId,
  programContent,
}) => {
  const { formatMessage } = useIntl()
  const { data: programContentBody } = useProgramContentBody(contentBodyId)
  const count = Array.isArray(programContentBody?.data?.questions) ? programContentBody?.data?.questions?.length : 0

  // TODO fetch endedAt from exam data
  const endedAt =
    programContent.metadata?.endedAt && moment(programContent.metadata?.endedAt).isValid()
      ? moment(programContent.metadata?.endedAt).toDate()
      : undefined

  return (
    <>
      <StyledIcon as={QuizIcon} className="mr-2" />
      <span>{formatMessage(programMessages.ProgramContentMenu.totalQuestion, { count })}</span>
      {endedAt && (
        <div className="d-flex align-items-center ml-3">
          <StyledIcon as={AiOutlineCalendar} className="mr-2" />
          {dateFormatter(endedAt, 'YYYY-MM-DD HH:mm')}
          <span className="ml-2">{formatMessage(programMessages.ProgramContentMenu.expired)}</span>
        </div>
      )}
    </>
  )
}

const CheckIconButton: React.FC<{ status: 'unread' | 'done' }> = ({ status }) => {
  const theme = useAppTheme()

  return (
    <Box position="relative">
      <Box
        position="absolute"
        w="20px"
        h="20px"
        border="1px solid transparent"
        borderRadius="50%"
        textAlign="center"
        fontSize="10px"
        lineHeight="20px"
        {...(status === 'unread'
          ? {
              borderColor: '#cdcdcd',
              color: 'transparent',
            }
          : status === 'done'
          ? { bg: `${theme.colors.primary[500]}`, color: '#fff' }
          : null)}
      >
        <Icon as={CheckIcon} />
      </Box>
    </Box>
  )
}

const EbookSecondaryMenu: React.FC<{
  programContentId: string
  tocs: {
    id: string
    label: string
    href: string
    position: number
    subitems?: {
      id: string
      label: string
      href: string
      position: number
    }[]
  }[]
  ebookCurrentToc: string | null
  ebookLocation: string | number
  onEbookLocationChange?: (loc: string | number) => void
}> = ({ programContentId, tocs, ebookCurrentToc, ebookLocation, onEbookLocationChange }) => {
  const theme = useAppTheme()
  const { programContentId: currentProgramContentId } = useParams<{
    programContentId?: string
  }>()
  const { tocProgress, refetch: refetchTocProgress } = useCurrentMemberEbookTocProgress(programContentId)

  useEffect(() => {
    refetchTocProgress()
  }, [ebookCurrentToc, ebookLocation, refetchTocProgress])

  return (
    <Box {...(currentProgramContentId === programContentId ? { bg: `${rgba(theme.colors.primary[500], 0.1)}` } : null)}>
      {tocs.map(toc => {
        return (
          <Box key={toc.id}>
            <Flex
              position="relative"
              justifyContent="space-between"
              p="0.75rem 2rem 0.75rem 2rem"
              cursor="pointer"
              {...(ebookCurrentToc && ebookCurrentToc !== '' && toc.href.includes(ebookCurrentToc)
                ? {
                    _before: {
                      content: '""',
                      position: 'absolute',
                      top: 0,
                      left: 0,
                      width: '4px',
                      height: '100%',
                      bg: `${theme.colors.primary[500]}`,
                    },
                  }
                : null)}
              onClick={() => {
                onEbookLocationChange?.(toc.href.replace('../', ''))
                refetchTocProgress()
              }}
            >
              <Box
                fontSize="14px"
                letterSpacing="0.18px"
                fontWeight="500"
                {...(ebookCurrentToc && ebookCurrentToc !== '' && toc.href.includes(ebookCurrentToc)
                  ? { color: `${theme.colors.primary[500]}` }
                  : '#585858')}
              >
                {toc.label}
              </Box>

              <CheckIconButton
                status={tocProgress.find(v => v.programContentTocId === toc.id)?.finishedAt ? 'done' : 'unread'}
              />
            </Flex>
            {toc.subitems?.map(subitem => (
              <Flex
                position="relative"
                justifyContent="space-between"
                p="0.75rem 2rem 0.75rem 4rem"
                letterSpacing="0.4px"
                fontWeight="500"
                cursor="pointer"
                {...(ebookCurrentToc && ebookCurrentToc !== '' && subitem.href.includes(ebookCurrentToc)
                  ? {
                      _before: {
                        content: '""',
                        position: 'absolute',
                        top: 0,
                        left: 0,
                        width: '4px',
                        height: '100%',
                        bg: `${theme.colors.primary[500]}`,
                      },
                    }
                  : null)}
                onClick={() => {
                  onEbookLocationChange?.(subitem.href.replace('../', ''))
                  refetchTocProgress()
                }}
              >
                <Box
                  fontSize="14px"
                  letterSpacing="0.18px"
                  fontWeight="500"
                  {...(ebookCurrentToc && ebookCurrentToc !== '' && subitem.href.includes(ebookCurrentToc)
                    ? { color: `${theme.colors.primary[500]}` }
                    : '#585858')}
                >
                  {subitem.label}
                </Box>

                <CheckIconButton
                  status={tocProgress.find(v => v.programContentTocId === subitem.id)?.finishedAt ? 'done' : 'unread'}
                />
              </Flex>
            ))}
          </Box>
        )
      })}
    </Box>
  )
}

const useProgramContentProgress = () => {
  const { programContentId } = useParams<{ programContentId: string }>()
  const { programContentProgress, refetchProgress } = useContext(ProgressContext)

  useEffect(() => {
    refetchProgress?.()
  }, [programContentId, refetchProgress])

  return programContentProgress
}

const useCurrentMemberEbookTocProgress = (programContentId: string) => {
  const { currentMemberId } = useAuth()
  const { data, refetch } = useQuery<
    hasura.PhGetCurrentMemberEbookTocProgress,
    hasura.PhGetCurrentMemberEbookTocProgressVariables
  >(
    gql`
      query PhGetCurrentMemberEbookTocProgress($programContentId: uuid!, $currentMemberId: String!) {
        program_content_ebook_toc_progress(
          where: {
            member_id: { _eq: $currentMemberId }
            program_content_ebook_toc: { program_content_id: { _eq: $programContentId } }
          }
        ) {
          program_content_ebook_toc_id
          latest_progress
          finished_at
        }
      }
    `,
    { variables: { programContentId, currentMemberId: currentMemberId || '' } },
  )
  const tocProgress =
    data?.program_content_ebook_toc_progress.map(v => ({
      programContentTocId: v.program_content_ebook_toc_id,
      latestProgress: v.latest_progress,
      finishedAt: v.finished_at ? new Date(v.finished_at) : null,
    })) || []
  return {
    tocProgress,
    refetch,
  }
}

export default ProgramContentMenu
