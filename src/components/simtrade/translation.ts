import { defineMessages } from 'react-intl'

const simtradeMessages = {
  SimtradeEntry: defineMessages({
    cancel: { id: 'simtrade.SimtradeEntry.cancel', defaultMessage: '取消' },
    checking: { id: 'simtrade.SimtradeEntry.checking', defaultMessage: '正在確認使用資格…' },
    confirm: { id: 'simtrade.SimtradeEntry.confirm', defaultMessage: '知道了' },
    emailUnverified: {
      id: 'simtrade.SimtradeEntry.emailUnverified',
      defaultMessage:
        '你的 Email 尚未驗證。請到「個人設定」按「寄驗證信」完成驗證，或登出後改用與帳號 Email 相同的 Google 帳號重新登入。',
    },
    failedDescription: { id: 'simtrade.SimtradeEntry.failedDescription', defaultMessage: '請稍後再試一次。' },
    failedTitle: { id: 'simtrade.SimtradeEntry.failedTitle', defaultMessage: '暫時無法確認使用資格' },
    login: { id: 'simtrade.SimtradeEntry.login', defaultMessage: '登入 nSchool' },
    loginDescription: {
      id: 'simtrade.SimtradeEntry.loginDescription',
      defaultMessage: '登入後會自動為你開啟模擬交易王。',
    },
    loginTitle: { id: 'simtrade.SimtradeEntry.loginTitle', defaultMessage: '請先登入' },
    notEnabledDescription: {
      id: 'simtrade.SimtradeEntry.notEnabledDescription',
      defaultMessage: '目前登入的帳號沒有模擬交易王的使用權。',
    },
    notEnabledTitle: { id: 'simtrade.SimtradeEntry.notEnabledTitle', defaultMessage: '尚未開通 模擬交易王' },
    retry: { id: 'simtrade.SimtradeEntry.retry', defaultMessage: '重試' },
  }),
}

export default simtradeMessages
