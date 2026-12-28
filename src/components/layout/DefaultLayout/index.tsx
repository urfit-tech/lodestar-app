import { Button, Menu, MenuButton, MenuItem, MenuList } from '@chakra-ui/react'
import { useApp } from 'lodestar-app-element/src/contexts/AppContext'
import { useAppTheme } from 'lodestar-app-element/src/contexts/AppThemeContext'
import { useAuth } from 'lodestar-app-element/src/contexts/AuthContext'
import { AppNavProps } from 'lodestar-app-element/src/types/app'
import React, { useContext, useState } from 'react'
import { useIntl } from 'react-intl'
import { Link, useHistory } from 'react-router-dom'
import styled from 'styled-components'
import AuthButton from '../../../containers/common/AuthButton'
import { useCustomRenderer } from '../../../contexts/CustomRendererContext'
import LocaleContext from '../../../contexts/LocaleContext'
import MediaPlayerContext from '../../../contexts/MediaPlayerContext'
import PodcastPlayerContext from '../../../contexts/PodcastPlayerContext'
import { commonMessages } from '../../../helpers/translation'
import { useNav } from '../../../hooks/data'
import { useMember, useVipTheme } from '../../../hooks/member'
import { EarthGlobalIcon } from '../../../images'
import DefaultAvatar from '../../../images/avatar.svg'
import AuthModal, { AuthModalContext } from '../../auth/AuthModal'
import CartDropdown from '../../checkout/CartDropdown'
import Footer from '../../common/Footer'
import MemberProfileButton from '../../common/MemberProfileButton'
import Responsive from '../../common/Responsive'
import NotificationDropdown from '../../notification/NotificationDropdown'
import { SimtradeEntryProvider, useSimtradeEntry } from '../../simtrade/SimtradeEntry'
import {
  CenteredBox,
  EmptyBlock,
  LayoutContentWrapper,
  LogoBlock,
  StyledLayout,
  StyledLayoutContent,
  StyledLayoutHeader,
  StyledLogo,
  StyledMenuItem,
  StyledNavAnimationButton,
  StyledNavButton,
  StyledNavTag,
} from './DefaultLayout.styled'
import GlobalSearchModal from './GlobalSearchModal'

const StyledLayoutWrapper = styled(StyledLayout)`
  height: 100%;
  overflow: hidden;
`
const StyledNotificationBar = styled.div<{ variant?: string }>`
  position: sticky;
  z-index: 500;
  top: 0;
  left: 0;
  height: 40px;
  line-height: 40px;
  width: 100%;
  background: ${props => (props.variant === 'warning' ? '#F56565' : '#111')};
  text-align: center;
  color: ${props => (props.variant === 'warning' ? 'white' : '#777')};
  font-weight: 500;
  font-size: 14px;
`
const StyledButton = styled(Button)<{ isVip?: boolean }>`
  &&,
  &&:hover,
  &&:active,
  &&:focus {
    background: transparent;
    color: ${props => (props.isVip ? '#ffffff' : props.theme['@nav-color'] || '#585858')};
  }
`

const ExternalNavButton: React.FC<{ nav: AppNavProps; isVip?: boolean; usePrimaryColor?: boolean }> = ({
  nav,
  isVip,
  usePrimaryColor,
}) => {
  const theme = useAppTheme()
  const { settings } = useApp()
  const simtradeEntry = useSimtradeEntry()
  const isSimtradeEntry = simtradeEntry.isEntry(nav.href)

  return (
    <Menu>
      <MenuButton
        as={settings['style.header.menu_button.animation.enable'] === '1' ? StyledNavAnimationButton : StyledNavButton}
        usePrimaryColor={usePrimaryColor}
        isVip={isVip}
        onClick={() => {
          if (isSimtradeEntry) {
            simtradeEntry.enter()
          } else {
            nav.href && window.open(nav.href, '_blank', 'noopener=yes,noreferrer=yes')
          }
        }}
      >
        {isSimtradeEntry ? nav.label : <Link to={nav.href ? nav.href : '#!'}>{nav.label}</Link>}
        {nav.tag && (
          <StyledNavTag borderRadius="full" color="#fff" bg={theme?.colors?.primary?.[500]}>
            {nav.tag}
          </StyledNavTag>
        )}
      </MenuButton>
    </Menu>
  )
}

const LayoutProviders: React.FC<{ authModal: React.ContextType<typeof AuthModalContext> }> = ({
  authModal,
  children,
}) => (
  <AuthModalContext.Provider value={authModal}>
    <SimtradeEntryProvider>{children}</SimtradeEntryProvider>
  </AuthModalContext.Provider>
)

const DefaultLayout: React.FC<{
  white?: boolean
  noHeader?: boolean | null
  noFooter?: boolean | null
  noCart?: boolean
  noGeneralLogin?: boolean
  noNotificationBar?: boolean
  centeredBox?: boolean
  footerBottomSpace?: string
  renderTitle?: () => React.ReactNode
  renderAuthModalTitle?: () => React.ReactNode
}> = ({
  white,
  noHeader,
  noFooter,
  noCart,
  noGeneralLogin,
  noNotificationBar,
  centeredBox,
  footerBottomSpace,
  renderTitle,
  renderAuthModalTitle,
  children,
}) => {
  const history = useHistory()
  const { formatMessage } = useIntl()
  const theme = useAppTheme()
  const { renderFooter } = useCustomRenderer()
  const { currentMemberId, isAuthenticated, currentMember } = useAuth()
  const { name, settings, enabledModules } = useApp()
  const { member } = useMember(currentMemberId || '')
  const { navs } = useNav()
  const { isVip } = useVipTheme()
  const { visible: podcastPlayerVisible } = useContext(PodcastPlayerContext)
  const { visible: mediaPlayerVisible } = useContext(MediaPlayerContext)
  const { currentLocale, setCurrentLocale, languagesList } = useContext(LocaleContext)
  const { renderCartButton, renderMyPageNavItem, renderCreatorPageNavItem } = useCustomRenderer()
  const [isBusinessMember, setIsBusinessMember] = useState(false)
  const [visible, setVisible] = useState(false)

  const isUnVerifiedEmails = member ? !member.verifiedEmails?.includes(member.email) : false

  const isPrimaryColorEnabled = Boolean(Number(settings['theme.@primary_color.enabled']))

  return (
    <LayoutProviders authModal={{ visible, setVisible, isBusinessMember, setIsBusinessMember }}>
      {visible && (
        <AuthModal
          noGeneralLogin={noGeneralLogin}
          renderTitle={renderAuthModalTitle}
          defaultAuthState={settings['entry_page.method'] === 'register' ? 'register' : 'login'}
        />
      )}

      <StyledLayoutWrapper
        className="layout-wrapper"
        variant={white ? 'white' : undefined}
        header={noHeader ? 'noHeader' : '' /* for remove blank on the top */}
      >
        {!noHeader ? (
          <StyledLayoutHeader
            className={`d-flex align-items-center justify-content-between ${noHeader ? 'hidden' : ''}`}
            usePrimaryColor={isPrimaryColorEnabled}
            isVip={isVip}
          >
            <div className="d-flex align-items-center">
              <LogoBlock className="mr-4">
                {renderTitle ? (
                  renderTitle()
                ) : (
                  <Link to="/">{settings['logo'] ? <StyledLogo src={settings['logo']} alt="logo" /> : name}</Link>
                )}
              </LogoBlock>
            </div>
            <div className="d-flex align-items-center">
              <Responsive.Desktop>
                {navs
                  .filter(nav => nav.block === 'header')
                  .map(nav =>
                    nav.external ? (
                      <ExternalNavButton key={nav.id} nav={nav} isVip={isVip} usePrimaryColor={isPrimaryColorEnabled} />
                    ) : (
                      <Menu key={nav.id}>
                        <MenuButton
                          as={
                            settings['style.header.menu_button.animation.enable'] === '1'
                              ? StyledNavAnimationButton
                              : StyledNavButton
                          }
                          usePrimaryColor={isPrimaryColorEnabled}
                          isVip={isVip}
                          onClick={e => {
                            if (nav.href) {
                              if (nav.href[0] === '/') {
                                history.push(nav.href)
                              } else {
                                window.location.assign(nav.href)
                              }
                            }
                          }}
                        >
                          <Link to={nav.href ? nav.href : '#!'}>{nav.label}</Link>
                          {nav.tag && (
                            <StyledNavTag borderRadius="full" color="#fff" bg={theme?.colors?.primary?.[500]}>
                              {nav.tag}
                            </StyledNavTag>
                          )}
                        </MenuButton>
                        {nav.subNavs.length > 0 && (
                          <MenuList>
                            {nav.subNavs?.map((subNav, idx) =>
                              subNav.external ? (
                                <StyledMenuItem
                                  key={idx}
                                  isVip={isVip}
                                  _focus={{
                                    bg: isVip ? '#2F387B' : '#fff',
                                    color: isVip ? '#ffffff' : theme?.colors?.primary?.[500],
                                  }}
                                  onClick={() =>
                                    subNav.href && window.open(subNav.href, '_blank', 'noopener=yes,noreferrer=yes')
                                  }
                                >
                                  {subNav.label}
                                </StyledMenuItem>
                              ) : (
                                <StyledMenuItem
                                  key={idx}
                                  isVip={isVip}
                                  _focus={{
                                    bg: isVip ? '#2F387B' : '#fff',
                                    color: isVip ? '#ffffff' : theme?.colors?.primary?.[500],
                                  }}
                                  onClick={() => {
                                    if (subNav.href) {
                                      if (subNav.href[0] === '/') {
                                        history.push(subNav.href)
                                      } else {
                                        window.location.assign(subNav.href)
                                      }
                                    }
                                  }}
                                >
                                  {subNav.label}
                                </StyledMenuItem>
                              ),
                            )}
                          </MenuList>
                        )}
                      </Menu>
                    ),
                  )}

                {isAuthenticated &&
                  (renderCreatorPageNavItem?.({
                    memberId: currentMemberId,
                  }) ||
                    (!!Number(settings['nav.creator_page.enabled']) && (
                      <Menu>
                        <MenuButton
                          as={
                            settings['style.header.menu_button.animation.enable'] === '1'
                              ? StyledNavAnimationButton
                              : StyledNavButton
                          }
                          usePrimaryColor={isPrimaryColorEnabled}
                          isVip={isVip}
                          onClick={() => history.push(`/creators/${currentMemberId}`)}
                        >
                          <Link to={`/creators/${currentMemberId}`}>
                            {settings['nav.creator_page.name'] || formatMessage(commonMessages.button.creatorPage)}
                          </Link>
                        </MenuButton>
                      </Menu>
                    )))}

                {isAuthenticated &&
                  (renderMyPageNavItem?.({
                    memberId: currentMemberId,
                  }) ||
                    (!(settings['nav.my_page.disable'] === '1') && (
                      <Menu>
                        <MenuButton
                          as={
                            settings['style.header.menu_button.animation.enable'] === '1'
                              ? StyledNavAnimationButton
                              : StyledNavButton
                          }
                          usePrimaryColor={isPrimaryColorEnabled}
                          isVip={isVip}
                          onClick={() => history.push(`/members/${currentMemberId}`)}
                        >
                          <Link to={`/members/${currentMemberId}`}>
                            {settings['nav.my_page.name'] || formatMessage(commonMessages.button.myPage)}
                          </Link>
                        </MenuButton>
                      </Menu>
                    )))}

                {isAuthenticated &&
                  (renderMyPageNavItem?.({
                    memberId: currentMemberId,
                  }) ||
                    (!(settings['nav.my_page.disable'] === '1') && (
                      <Menu>
                        <MenuButton
                          as={
                            settings['style.header.menu_button.animation.enable'] === '1'
                              ? StyledNavAnimationButton
                              : StyledNavButton
                          }
                          usePrimaryColor={isPrimaryColorEnabled}
                          isVip={isVip}
                          onClick={() => history.push(`/members/${currentMemberId}/class`)}
                        >
                          <Link to={`/members/${currentMemberId}/class`}>
                            {formatMessage(commonMessages.button.myClass)}
                          </Link>
                        </MenuButton>
                      </Menu>
                    )))}
              </Responsive.Desktop>

              {enabledModules.locale ? (
                <Responsive.Desktop>
                  <Menu>
                    <MenuButton p="1rem">
                      <StyledButton isVip={isVip}>
                        <EarthGlobalIcon height="24px" width="24px" />
                      </StyledButton>
                    </MenuButton>
                    <MenuList>
                      {languagesList.map(supportedLocale => (
                        <MenuItem
                          key={supportedLocale.locale}
                          style={{ lineHeight: '2rem' }}
                          defaultValue={currentLocale}
                          onClick={() => setCurrentLocale?.(supportedLocale.locale)}
                          value={supportedLocale.locale}
                        >
                          {supportedLocale.label}
                        </MenuItem>
                      ))}
                    </MenuList>
                  </Menu>
                </Responsive.Desktop>
              ) : null}

              {(enabledModules.search || enabledModules.search_advanced) && <GlobalSearchModal />}
              {!noCart &&
                !settings['feature.cart.disable'] &&
                (renderCartButton ? renderCartButton() : <CartDropdown />)}
              {currentMemberId && !settings['feature.notify.disable'] && <NotificationDropdown />}
              {currentMemberId && currentMember ? (
                <MemberProfileButton
                  id={currentMemberId}
                  name={currentMember.name}
                  username={currentMember.username}
                  email={currentMember.email}
                  pictureUrl={member?.pictureUrl || DefaultAvatar}
                />
              ) : (
                <AuthButton />
              )}
            </div>
          </StyledLayoutHeader>
        ) : null}

        <StyledLayoutContent id="layout-content" className={`${noHeader ? 'full-height' : ''}`}>
          {settings['feature.email_verification.enabled'] === '1' && isUnVerifiedEmails && !noNotificationBar && (
            <StyledNotificationBar variant="warning">
              <p>
                {formatMessage(commonMessages.message.warning.emailVerification)}
                <Link to={`/settings/profile#account`}>{formatMessage(commonMessages.defaults.check)}</Link>
              </p>
            </StyledNotificationBar>
          )}

          <LayoutContentWrapper
            footerHeight={noFooter ? 0 : settings['footer.type'] === 'multiline' ? 108 : 65}
            centeredBox={centeredBox}
          >
            {centeredBox ? <CenteredBox>{children}</CenteredBox> : children}
          </LayoutContentWrapper>

          {!noFooter ? renderFooter?.({ DefaultFooter: Footer }) || <Footer /> : null}
          {/* more space for fixed blocks */}
          <Responsive.Default>
            {typeof footerBottomSpace === 'string' && <EmptyBlock height={footerBottomSpace} />}
          </Responsive.Default>
          {(podcastPlayerVisible || mediaPlayerVisible) && <EmptyBlock height="76px" />}
        </StyledLayoutContent>
      </StyledLayoutWrapper>
    </LayoutProviders>
  )
}

export default DefaultLayout
