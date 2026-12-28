import { MenuOutlined } from '@ant-design/icons'
import { ChevronDownIcon, ChevronRightIcon } from '@chakra-ui/icons'
import { Box, Button, ButtonProps, Center, Collapse, Flex, Icon, Spacer, useDisclosure } from '@chakra-ui/react'
import { List, message, Popover } from 'antd'
import { useApp } from 'lodestar-app-element/src/contexts/AppContext'
import { useAuth } from 'lodestar-app-element/src/contexts/AuthContext'
import { parsePayload } from 'lodestar-app-element/src/hooks/util'
import { AppNavProps } from 'lodestar-app-element/src/types/app'
import React, { useContext } from 'react'
import { useIntl } from 'react-intl'
import { Link, useHistory } from 'react-router-dom'
import styled from 'styled-components'
import { useCustomRenderer } from '../../contexts/CustomRendererContext'
import PodcastPlayerContext from '../../contexts/PodcastPlayerContext'
import { commonMessages } from '../../helpers/translation'
import { useNav } from '../../hooks/data'
import { PlusIcon } from '../../images/index'
import { AuthModalContext } from '../auth/AuthModal'
import { useSimtradeEntry } from '../simtrade/SimtradeEntry'
import { MemberAdminMenu } from './AdminMenu'
import GlobalSearchInput from './GlobalSearchInput'
import LocaleCollapse from './LocaleCollapse'
import MemberAvatar from './MemberAvatar'
import Responsive from './Responsive'

export const Wrapper = styled.div`
  padding: 12px 0;
  width: 100vw;
  max-width: 320px;
`
export const StyledList = styled(List)`
  && {
    padding: 0 12px;
    max-height: 70vh;
    overflow-y: auto;
    overflow-x: hidden;

    a {
      color: rgba(0, 0, 0, 0.65);
    }
  }
`
export const BlankIcon = styled.i`
  display: inline-block;
  width: 16px;
  height: 16px;
`
export const BorderedItem = styled(List.Item)`
  border-bottom: 1px solid #e8e8e8;

  &.shift-left {
    margin-left: -24px;
    margin-right: -12px;
  }
`
const StyledCollapseIconWrapper = styled(Box)`
  && {
    margin: auto 0;
  }
`
const StyledListItem = styled(Flex)`
  padding: 16px 16px 16px 0px;
`

const StyledButton = styled((props: ButtonProps) => <Button {...props} />)`
  &&,
  &&:hover,
  &&:active,
  &&:focus {
    background: transparent;
    color: ${props => props.theme['@nav-color'] || '#585858'};
  }
`

export const CollapseNavLinks: React.FC<{ nav: AppNavProps }> = ({ nav }) => {
  const { isOpen, onToggle } = useDisclosure()
  const simtradeEntry = useSimtradeEntry()

  const ListItem = (
    <List.Item key={nav.id} style={{ cursor: 'pointer' }}>
      {nav.icon ? <Icon type={nav.icon} className="mr-2" /> : <BlankIcon className="mr-2" />}
      {nav.label}
    </List.Item>
  )

  if (simtradeEntry.isEntry(nav.href)) {
    return <div onClick={simtradeEntry.enter}>{ListItem}</div>
  }

  return (
    <>
      {nav.href ? (
        <>
          {nav.external ? (
            <a key={nav.id} href={nav.href} target="_blank" rel="noopener noreferrer">
              {ListItem}
            </a>
          ) : (
            <Link key={nav.id} to={nav.href}>
              {ListItem}
            </Link>
          )}
        </>
      ) : (
        <>
          <Box d="flex" justifyContent="space-between" cursor="pointer" onClick={onToggle}>
            <Box>{ListItem}</Box>
            <StyledCollapseIconWrapper>
              {isOpen ? <ChevronDownIcon w="16px" /> : <ChevronRightIcon w="16px" />}
            </StyledCollapseIconWrapper>
          </Box>
          <Collapse in={isOpen} animateOpacity style={{ background: '#f7f8f8', margin: '0 -12px' }}>
            {nav.subNavs.map(subNav => {
              const navListItem = (
                <List.Item key={subNav.id}>
                  {subNav.icon ? <Icon type={subNav.icon} className="mr-2" /> : <BlankIcon className="mr-2" />}
                  {subNav.label}
                </List.Item>
              )
              return (
                <Box ml="3rem" style={{ cursor: 'pointer' }}>
                  {subNav.external ? (
                    <a key={subNav.id} href={subNav.href} target="_blank" rel="noopener noreferrer">
                      {navListItem}
                    </a>
                  ) : (
                    <Link key={subNav.id} to={subNav.href}>
                      {navListItem}
                    </Link>
                  )}
                </Box>
              )
            })}
          </Collapse>
        </>
      )}
    </>
  )
}

export const CustomNavLinks: React.FC = () => {
  const { navs } = useNav()

  return (
    <>
      {navs
        .filter(nav => nav.block === 'header')
        .map(nav => {
          return <CollapseNavLinks key={nav.id} nav={nav} />
        })}
    </>
  )
}

const DefaultLogout: React.FC<{ onClick?: React.MouseEventHandler<HTMLDivElement> }> = ({ onClick }) => {
  const { formatMessage } = useIntl()
  const history = useHistory()
  const { close } = useContext(PodcastPlayerContext)
  const { logout } = useAuth()

  return (
    <List.Item
      className="cursor-pointer"
      onClick={
        onClick ||
        (() => {
          close?.()
          logout && logout()
          history.push('/')
          message.success(formatMessage(commonMessages.button.logoutSuccess))
        })
      }
    >
      <Icon type="logout" className="mr-2" />
      {formatMessage(commonMessages.content.logout)}
    </List.Item>
  )
}

const MemberProfileButton: React.FC<{
  id: string
  name: string
  username: string
  email: string
  pictureUrl: string | null
}> = member => {
  const { formatMessage } = useIntl()
  const history = useHistory()
  const { close } = useContext(PodcastPlayerContext)
  const { setVisible: setAuthModalVisible, setIsBusinessMember } = useContext(AuthModalContext)
  const { renderMemberProfile, renderMemberAdminMenu, renderLogout, renderMyPageNavItem, renderCreatorPageNavItem } =
    useCustomRenderer()
  const { logout, switchMember, authToken } = useAuth()
  const { enabledModules, settings } = useApp()

  const authPayload = parsePayload(authToken || '')
  const loggedInMembers = authPayload?.loggedInMembers || []

  const content = (
    <Wrapper>
      <StyledList split={false}>
        {enabledModules.search && (
          <Responsive.Default>
            <GlobalSearchInput />
          </Responsive.Default>
        )}

        <BorderedItem className="justify-content-between">
          {renderMemberProfile?.(member) || (
            <>
              {settings['feature.profile'] ? (
                <Link to={`/@${member.username}`}>
                  <span className="mr-1">{member.name}</span>
                  <small>@{member.username}</small>
                </Link>
              ) : (
                <div>
                  <span className="mr-1">{member.name}</span>
                  <small>@{member.username}</small>
                </div>
              )}

              <Responsive.Default>
                <MemberAvatar memberId={member.id} size={36} />
              </Responsive.Default>
            </>
          )}
        </BorderedItem>

        <Responsive.Default>
          <CustomNavLinks />
          {renderCreatorPageNavItem?.({ memberId: member.id }) ||
            (!!Number(settings['nav.creator_page.enabled']) && (
              <List.Item onClick={() => history.push(`/creators/${member.id}`)} style={{ cursor: 'pointer' }}>
                <BlankIcon className="mr-2" />
                {settings['nav.creator_page.name'] || formatMessage(commonMessages.content.creatorPage)}
              </List.Item>
            ))}

          {enabledModules.locale ? <LocaleCollapse /> : null}

          {renderMyPageNavItem?.({ memberId: member.id }) ||
            (!(settings['nav.my_page.disable'] === '1') && (
              <BorderedItem onClick={() => history.push(`/members/${member.id}`)} style={{ cursor: 'pointer' }}>
                <BlankIcon className="mr-2" />
                {settings['nav.my_page.name'] || formatMessage(commonMessages.content.myPage)}
              </BorderedItem>
            ))}
        </Responsive.Default>

        <BorderedItem className="shift-left">
          <MemberAdminMenu renderAdminMenu={renderMemberAdminMenu} style={{ border: 'none' }} />
        </BorderedItem>

        <BorderedItem>
          {renderLogout?.({
            logout: () => {
              close?.()
              logout?.()
            },
            DefaultLogout,
          }) || <DefaultLogout />}
        </BorderedItem>

        {enabledModules.business_member &&
          loggedInMembers
            ?.filter(m => authPayload?.sub !== m.id)
            ?.map(m => {
              return (
                <StyledListItem key={m.id}>
                  <Center mr="1">
                    <MemberAvatar memberId={m.id} size={25} />
                  </Center>
                  <Center>{m.name}</Center>
                  <Spacer />
                  <Center
                    className="cursor-pointer"
                    onClick={() => {
                      switchMember?.({ memberId: m.id })
                    }}
                  >
                    {formatMessage(commonMessages.ui.switch)}
                  </Center>
                </StyledListItem>
              )
            })}

        {enabledModules.business_member && (
          <StyledListItem
            className="cursor-pointer"
            onClick={() => {
              setIsBusinessMember?.(true)
              setAuthModalVisible?.(true)
            }}
          >
            <Center mr="2">
              <PlusIcon />
            </Center>
            {formatMessage(commonMessages.content.registerCompany)}
          </StyledListItem>
        )}
      </StyledList>
    </Wrapper>
  )

  return (
    <>
      <Responsive.Default>
        <Popover placement="bottomRight" trigger="click" content={content}>
          <StyledButton>
            <Icon as={MenuOutlined} />
          </StyledButton>
        </Popover>
      </Responsive.Default>

      <Responsive.Desktop>
        <Popover placement="bottomRight" trigger="click" content={content}>
          <div className="cursor-pointer">
            {renderMemberProfile?.(member) || <MemberAvatar memberId={member.id} size={36} />}
          </div>
        </Popover>
      </Responsive.Desktop>
    </>
  )
}

export default MemberProfileButton
