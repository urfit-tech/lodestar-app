import { Button } from '@chakra-ui/react'
import React from 'react'
import { useIntl } from 'react-intl'
import programMessages from './translation'

export const INTERACTIVE_CONTENT_TYPE = 'interactive'

// The unit's page URL comes from the admin form (program_content_body.data.url).
// Only https links are followed; the unit ID is added so the page knows which unit it serves.
export const getInteractiveContentUrl = (rawUrl: unknown, programContentId: string): string | null => {
  if (typeof rawUrl !== 'string' || !rawUrl.trim()) {
    return null
  }
  try {
    const url = new URL(rawUrl.trim())
    if (url.protocol !== 'https:') {
      return null
    }
    url.searchParams.set('programContentId', programContentId)
    return url.toString()
  } catch {
    return null
  }
}

const ProgramContentInteractiveBlock: React.FC<{
  programContentId: string
  url: unknown
}> = ({ programContentId, url }) => {
  const { formatMessage } = useIntl()
  const href = getInteractiveContentUrl(url, programContentId)

  return (
    <div className="d-flex justify-content-center my-4">
      {href ? (
        <Button as="a" href={href} colorScheme="primary">
          {formatMessage(programMessages.ProgramContentInteractiveBlock.start)}
        </Button>
      ) : (
        <p>{formatMessage(programMessages.ProgramContentInteractiveBlock.notReady)}</p>
      )}
    </div>
  )
}

export default ProgramContentInteractiveBlock
