import { gql, useMutation, useQuery } from '@apollo/client'
import axios from 'axios'
import { useAuth } from 'lodestar-app-element/src/contexts/AuthContext'
import { flatten, prop, sum, uniqBy } from 'ramda'
import { useCallback, useEffect, useRef, useState } from 'react'
import { DeepPick } from 'ts-deep-pick/lib'
import hasura from '../hasura'
import {
  Activity,
  ActivityFromLodestarAPI,
  ActivitySession,
  ActivitySessionTicketEnrollment,
  ActivityTicket,
} from '../types/activity'

export const usePublishedActivityCollection = (options?: { organizerId?: string; categoryId?: string }) => {
  const { loading, error, data, refetch } = useQuery<
    hasura.GET_PUBLISHED_ACTIVITY_COLLECTION,
    hasura.GET_PUBLISHED_ACTIVITY_COLLECTIONVariables
  >(
    gql`
      query GET_PUBLISHED_ACTIVITY_COLLECTION($condition: activity_bool_exp!) {
        activity(where: $condition, order_by: [{ position: asc }, { published_at: desc }]) {
          id
          cover_url
          title
          published_at
          is_participants_visible
          organizer_id
          support_locales
          activity_tags {
            tag_name
          }
          activity_categories {
            id
            category {
              id
              name
              position
            }
          }
        }
      }
    `,
    {
      variables: {
        condition: {
          organizer_id: { _eq: options?.organizerId },
          published_at: { _is_null: false, _lte: 'now()' },
          is_private: { _eq: false },
        },
      },
    },
  )

  const { loading: getActivityTileLoading, data: getActivityTileData } = useQuery<
    hasura.GET_ACTIVITY_TITLE,
    hasura.GET_ACTIVITY_TITLEVariables
  >(
    gql`
      query GET_ACTIVITY_TITLE($categoryId: String!) {
        category_by_pk(id: $categoryId) {
          id
          name
        }
      }
    `,
    {
      variables: {
        categoryId: options?.categoryId || '',
      },
    },
  )

  const activities: DeepPick<
    Activity,
    | 'id'
    | 'coverUrl'
    | 'title'
    | 'description'
    | 'isParticipantsVisible'
    | 'organizerId'
    | 'supportLocales'
    | 'categories'
    | 'tags'
    | 'publishedAt'
  >[] =
    loading || error || !data
      ? []
      : data.activity
          .filter(activity =>
            options?.categoryId
              ? activity.activity_categories.some(category => category.category.id === options.categoryId)
              : activity,
          )
          .map(activity => ({
            id: activity.id,
            coverUrl: activity.cover_url || null,
            title: activity.title,
            description: '',
            isParticipantsVisible: activity.is_participants_visible,
            publishedAt: activity.published_at ? new Date(activity.published_at) : null,
            organizerId: activity.organizer_id,
            supportLocales: activity.support_locales,
            tags: activity.activity_tags.map(v => v.tag_name),
            categories: activity.activity_categories.map(activityCategory => ({
              id: activityCategory.category.id,
              name: activityCategory.category.name,
              position: activityCategory.category.position,
            })),
          }))

  return {
    loadingActivities: loading,
    errorActivities: error,
    refetchActivities: refetch,
    activities,
    title: getActivityTileData?.category_by_pk?.name,
    getActivityTileLoading,
  }
}

export const useEnrolledActivityTickets = (memberId: string) => {
  const { loading, error, data, refetch } = useQuery<
    hasura.GET_ENROLLED_ACTIVITY_TICKETS,
    hasura.GET_ENROLLED_ACTIVITY_TICKETSVariables
  >(
    gql`
      query GET_ENROLLED_ACTIVITY_TICKETS($memberId: String!) {
        activity_ticket_enrollment(
          where: { member_id: { _eq: $memberId } }
          order_by: { order_log: { created_at: desc_nulls_last } }
        ) {
          order_log_id
          order_product_id
          activity_ticket_id
          activity_ticket {
            activity_session_tickets(order_by: { activity_session: { started_at: asc } }) {
              activity_session {
                id
                started_at
                ended_at
              }
            }
          }
        }
      }
    `,
    { variables: { memberId }, fetchPolicy: 'no-cache' },
  )

  const enrolledActivityTickets: {
    orderLogId: string
    orderProductId: string
    activityTicketId: string
  }[] =
    loading || error || !data
      ? []
      : data.activity_ticket_enrollment.map(ticketEnrollment => ({
          orderLogId: ticketEnrollment.order_log_id || '',
          orderProductId: ticketEnrollment.order_product_id || '',
          activityTicketId: ticketEnrollment.activity_ticket_id,
        }))

  const enrolledActivitySessions: {
    id: string
    endedAt: Date
    isExpired: boolean
    orderLogId: string
    orderProductId: string
  }[] = uniqBy(
    prop('id'),
    flatten(
      data?.activity_ticket_enrollment.map(
        te =>
          te.activity_ticket?.activity_session_tickets.map(st => ({
            id: st.activity_session.id,
            endedAt: new Date(st.activity_session.ended_at),
            isExpired: Date.now() > new Date(st.activity_session.ended_at).getTime(),
            orderLogId: te.order_log_id || '',
            orderProductId: te.order_product_id || '',
          })) || [],
      ) || [],
    ),
  )

  return {
    loadingTickets: loading,
    errorTickets: error,
    refetchTickets: refetch,
    enrolledActivityTickets,
    enrolledActivitySessions,
  }
}

export const useEnrolledActivityTicket = (memberId: string) => {
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<any>()
  const [data, setData] = useState<ActivitySessionTicketEnrollment[]>([])

  const fetch = useCallback(async () => {
    if (memberId) {
      const route = `/activity/`
      try {
        setLoading(true)
        const { data } = await axios.get(`${process.env.REACT_APP_LODESTAR_SERVER_ENDPOINT}${route}`, {
          params: { memberId },
        })

        setData(data)
      } catch (err) {
        console.log(err)
        setError(err)
      } finally {
        setLoading(false)
      }
    }
  }, [memberId])

  useEffect(() => {
    fetch()
  }, [fetch])

  return {
    loading,
    error,
    data,
    fetch,
  }
}

export const useEnrolledActivity = (activityId: string, memberId: string) => {
  const { authToken } = useAuth()
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<any>()
  const [data, setData] = useState<ActivityFromLodestarAPI>()
  const latestRequestRef = useRef(0)

  const fetch = useCallback(async () => {
    if (activityId) {
      const requestId = ++latestRequestRef.current
      const isLatest = () => requestId === latestRequestRef.current
      const url = `${process.env.REACT_APP_LODESTAR_SERVER_ENDPOINT}/activity/${activityId}`
      const params = { memberId }
      setLoading(true)
      setError(undefined)
      try {
        // With the login token the server shows an unpublished activity to its admins and ticket holders,
        // and gives ticket holders their online session links. A rejected token falls back to the public view.
        const { data } = authToken
          ? await axios
              .get(url, { params, headers: { authorization: `Bearer ${authToken}` } })
              .catch(err => (err?.response?.status === 401 ? axios.get(url, { params }) : Promise.reject(err)))
          : await axios.get(url, { params })

        isLatest() && setData(data)
      } catch (err) {
        console.log(err)
        isLatest() && setError(err)
      } finally {
        isLatest() && setLoading(false)
      }
    }
  }, [activityId, memberId, authToken])

  useEffect(() => {
    fetch()
  }, [fetch])

  return {
    loading,
    error,
    data,
    fetch,
  }
}

export const useActivitySessionEnrollment = (sessionId: string) => {
  const { loading, error, data, refetch } = useQuery<
    hasura.GET_ACTIVITY_SESSIONEnrollment,
    hasura.GET_ACTIVITY_SESSIONEnrollmentVariables
  >(
    gql`
      query GET_ACTIVITY_SESSIONEnrollment($sessionId: uuid!) {
        activity_session_by_pk(id: $sessionId) {
          id
          ticket_enrollment_count {
            activity_offline_session_ticket_count
            activity_online_session_ticket_count
          }
        }
      }
    `,
    {
      variables: {
        sessionId,
      },
    },
  )

  const session: {
    id: string
    enrollmentAmount: { online: number; offline: number }
  } | null =
    loading || error || !data || !data.activity_session_by_pk
      ? null
      : {
          id: data.activity_session_by_pk.id,
          enrollmentAmount: {
            offline: data.activity_session_by_pk.ticket_enrollment_count?.activity_offline_session_ticket_count || 0,
            online: data.activity_session_by_pk.ticket_enrollment_count?.activity_online_session_ticket_count || 0,
          },
        }

  return {
    loadingSession: loading,
    errorSession: error,
    session,
    refetchSession: refetch,
  }
}

export const useActivity = ({ activityId, memberId }: { activityId: string; memberId: string }) => {
  const { loading, error, data } = useQuery<hasura.GET_ACTIVITY, hasura.GET_ACTIVITYVariables>(
    gql`
      query GET_ACTIVITY($activityId: uuid!, $memberId: String!) {
        activity_by_pk(id: $activityId) {
          id
          organizer_id
          cover_url
          title
          description
          published_at
          is_participants_visible
          support_locales
          activity_tags {
            tag_name
          }
          activity_categories {
            id
            category {
              id
              name
            }
          }
          activity_sessions(order_by: { started_at: asc }) {
            id
            online_link_access {
              online_link
            }
            location
            started_at
            ended_at
          }
          activity_tickets(where: { is_published: { _eq: true } }, order_by: { ended_at: asc }) {
            id
            count
            description
            started_at
            is_published
            ended_at
            price
            title
            currency_id
            activity_session_tickets {
              id
              activity_session_type
              activity_session {
                id
                title
              }
            }
            activity_ticket_enrollment_count {
              enrollment_count
            }
            activity_ticket_enrollments(where: { member_id: { _eq: $memberId } }) {
              order_log_id
              order_product_id
            }
          }
        }
      }
    `,
    {
      variables: {
        activityId,
        memberId,
      },
    },
  )

  const activity: DeepPick<
    Activity,
    | 'id'
    | 'title'
    | 'description'
    | 'coverUrl'
    | 'publishedAt'
    | 'organizerId'
    | 'tags'
    | 'isParticipantsVisible'
    | 'supportLocales'
    | 'tickets'
    | 'categories'
    | 'sessions.[].id'
    | 'sessions.[].location'
    | 'sessions.[].onlineLink'
    | 'sessions.[].startedAt'
    | 'sessions.[].endedAt'
    | 'ticketSessions.[].ticket.id'
    | 'ticketSessions.[].session.id'
    | 'ticketSessions.[].session.title'
    | 'ticketSessions.[].session.type'
  > | null = data?.activity_by_pk
    ? {
        id: activityId,
        title: data.activity_by_pk.title,
        description: data.activity_by_pk.description || '',
        coverUrl: data.activity_by_pk.cover_url || null,
        publishedAt: data.activity_by_pk.published_at ? new Date(data.activity_by_pk.published_at) : null,
        organizerId: data.activity_by_pk.organizer_id,
        tags: data.activity_by_pk.activity_tags.map(v => v.tag_name),
        isParticipantsVisible: data.activity_by_pk.is_participants_visible,
        supportLocales: data.activity_by_pk.support_locales,
        tickets: data.activity_by_pk.activity_tickets.map(v => ({
          id: v.id,
          title: v.title,
          price: v.price,
          count: v.count,
          description: v.description || '',
          startedAt: new Date(v.started_at),
          endedAt: new Date(v.ended_at),
          isPublished: v.is_published,
          currencyId: v.currency_id,
          sessions: v.activity_session_tickets.map(v => ({
            id: v.activity_session.id,
            type: v.activity_session_type as ActivitySession['type'],
            title: v.activity_session.title,
          })),
          participants: v.activity_ticket_enrollment_count?.enrollment_count || 0,
          enrollments: v.activity_ticket_enrollments.map(v => ({
            orderId: v.order_log_id || '',
            orderProductId: v.order_product_id,
          })),
        })),
        categories: data.activity_by_pk.activity_categories.map(v => ({
          id: v.category.id,
          name: v.category.name,
        })),
        sessions: data.activity_by_pk.activity_sessions.map(v => ({
          id: v.id,
          location: v.location || null,
          onlineLink: v.online_link_access?.online_link || null,
          startedAt: new Date(v.started_at),
          endedAt: new Date(v.ended_at),
        })),
        ticketSessions: data.activity_by_pk.activity_tickets.flatMap(v =>
          v.activity_session_tickets.map(w => ({
            ticket: { id: v.id },
            session: {
              id: w.activity_session.id,
              title: w.activity_session.title,
              type: w.activity_session_type as ActivitySession['type'],
            },
          })),
        ),
      }
    : null

  return {
    loading,
    error,
    activity,
  }
}

export const useActivitySession = (sessionId: string, memberId: string) => {
  const { loading, error, data, refetch } = useQuery<hasura.GET_ACTIVITY_SESSION, hasura.GET_ACTIVITY_SESSIONVariables>(
    gql`
      query GET_ACTIVITY_SESSION($sessionId: uuid!, $memberId: String!) {
        activity_session_by_pk(id: $sessionId) {
          id
          title
          started_at
          ended_at
          location
          online_link_access {
            online_link
          }
          description
          threshold
          activity {
            title
            cover_url
            is_participants_visible
          }
          activity_session_tickets {
            session_type: activity_session_type
            activity_ticket {
              count
            }
          }
          activity_enrollments(where: { member_id: { _eq: $memberId } }) {
            member_id
          }
          activity_enrollments_aggregate {
            aggregate {
              count
            }
          }
          ticket_enrollment_count {
            activity_offline_session_ticket_count
            activity_online_session_ticket_count
          }
        }
      }
    `,
    {
      variables: {
        sessionId,
        memberId,
      },
    },
  )

  const session: {
    id: string
    title: string
    startedAt: Date
    endedAt: Date
    location: string | null
    onlineLink: string | null
    description: string | null
    threshold: number | null
    activity: {
      title: string
      coverUrl: string | null
    }
    isParticipantsVisible: boolean
    isEnrolled: boolean
    enrollmentAmount: { online: number; offline: number }
    maxAmount: { online: number; offline: number }
  } | null =
    loading || error || !data || !data.activity_session_by_pk
      ? null
      : {
          id: data.activity_session_by_pk.id,
          title: data.activity_session_by_pk.title,
          startedAt: new Date(data.activity_session_by_pk.started_at),
          endedAt: new Date(data.activity_session_by_pk.ended_at),
          location: data.activity_session_by_pk.location || null,
          onlineLink: data.activity_session_by_pk.online_link_access?.online_link || null,
          description: data.activity_session_by_pk.description || null,
          threshold: data.activity_session_by_pk.threshold,
          activity: {
            title: data.activity_session_by_pk.activity.title,
            coverUrl: data.activity_session_by_pk.activity.cover_url || null,
          },
          isParticipantsVisible: data.activity_session_by_pk.activity.is_participants_visible,
          isEnrolled: data.activity_session_by_pk.activity_enrollments.length > 0,
          enrollmentAmount: {
            offline: data.activity_session_by_pk.ticket_enrollment_count?.activity_offline_session_ticket_count || 0,
            online: data.activity_session_by_pk.ticket_enrollment_count?.activity_online_session_ticket_count || 0,
          },
          maxAmount: {
            offline: sum(
              data.activity_session_by_pk.activity_session_tickets
                .filter(sessionTicket => sessionTicket.session_type === 'offline')
                .map(sessionTicket => sessionTicket.activity_ticket?.count || 0),
            ),
            online: sum(
              data.activity_session_by_pk.activity_session_tickets
                .filter(sessionTicket => sessionTicket.session_type === 'online')
                .map(sessionTicket => sessionTicket.activity_ticket?.count || 0),
            ),
          },
        }

  return {
    loadingSession: loading,
    errorSession: error,
    session,
    refetchSession: refetch,
  }
}

export const useActivityTicket = (ticketId: string) => {
  const { loading, error, data, refetch } = useQuery<hasura.GET_TICKET, hasura.GET_TICKETVariables>(
    gql`
      query GET_TICKET($ticketId: uuid!) {
        activity_ticket_by_pk(id: $ticketId) {
          id
          title
          description
          is_published
          started_at
          ended_at
          count
          price
          currency_id
          activity_session_tickets(order_by: { activity_session: { started_at: asc } }) {
            id
            activity_session_type
            activity_session {
              id
              title
              description
              location
              online_link_access {
                online_link
              }
              started_at
              ended_at
              threshold
            }
          }

          activity {
            id
            title
            is_participants_visible
            cover_url
            published_at
            activity_categories {
              id
              category {
                id
                name
              }
              position
            }
          }
        }
      }
    `,
    {
      variables: { ticketId },
    },
  )

  const ticket: DeepPick<
    ActivityTicket,
    | 'id'
    | 'startedAt'
    | 'endedAt'
    | 'price'
    | 'count'
    | 'description'
    | 'isPublished'
    | 'title'
    | 'currencyId'
    | 'sessions.[].id'
    | 'sessions.[].type'
    | 'sessions.[].title'
    | 'sessions.[].description'
    | 'sessions.[].threshold'
    | 'sessions.[].startedAt'
    | 'sessions.[].endedAt'
    | 'sessions.[].location'
    | 'sessions.[].onlineLink'
    | 'activity.id'
    | 'activity.title'
    | 'activity.coverUrl'
    | 'activity.categories'
  > | null =
    loading || error || !data || !data.activity_ticket_by_pk
      ? null
      : {
          id: data.activity_ticket_by_pk.id,
          startedAt: new Date(data.activity_ticket_by_pk.started_at),
          endedAt: new Date(data.activity_ticket_by_pk.ended_at),
          price: data.activity_ticket_by_pk.price,
          count: data.activity_ticket_by_pk.count,
          description: data.activity_ticket_by_pk.description || '',
          isPublished: data.activity_ticket_by_pk.is_published,
          title: data.activity_ticket_by_pk.title,
          currencyId: data.activity_ticket_by_pk.currency_id,
          sessions: data.activity_ticket_by_pk.activity_session_tickets.map(activitySessionTicket => ({
            id: activitySessionTicket.activity_session.id,
            type: activitySessionTicket.activity_session_type as ActivitySession['type'],
            title: activitySessionTicket.activity_session.title,
            description: activitySessionTicket.activity_session.description || '',
            threshold: activitySessionTicket.activity_session.threshold,
            startedAt: new Date(activitySessionTicket.activity_session.started_at),
            endedAt: new Date(activitySessionTicket.activity_session.ended_at),
            location: activitySessionTicket.activity_session.location || null,
            onlineLink: activitySessionTicket.activity_session.online_link_access?.online_link || null,
          })),
          activity: {
            id: data.activity_ticket_by_pk.activity.id,
            title: data.activity_ticket_by_pk.activity.title,
            coverUrl: data.activity_ticket_by_pk.activity.cover_url || null,
            categories: data.activity_ticket_by_pk.activity.activity_categories.map(activityCategory => ({
              id: activityCategory.category.id,
              name: activityCategory.category.name,
              position: activityCategory.position,
            })),
          },
        }

  return {
    loadingTicket: loading,
    errorTicket: error,
    ticket,
    refetchTicket: refetch,
  }
}

export const GetActivityTicketsByIds = gql`
  query GetActivityTicketsByIds($ids: [uuid!]!) {
    activity_ticket(where: { id: { _in: $ids } }) {
      id
      title
      description
      is_published
      started_at
      ended_at
      count
      price
      currency_id
      activity_session_tickets(order_by: { activity_session: { started_at: asc } }) {
        id
        activity_session_type
        activity_session {
          id
          title
          description
          location
          online_link_access {
            online_link
          }
          started_at
          ended_at
          threshold
        }
      }
      activity {
        id
        title
        is_participants_visible
        cover_url
        published_at
        activity_categories {
          id
          category {
            id
            name
          }
          position
        }
      }
    }
  }
`

export const useActivityTicketsByIds = (ids: string[]) => {
  const uniqueIds = Array.from(new Set(ids.filter(id => id)))
  const { loading, error, data, refetch } = useQuery<
    hasura.GetActivityTicketsByIds,
    hasura.GetActivityTicketsByIdsVariables
  >(GetActivityTicketsByIds, {
    variables: { ids: uniqueIds },
    skip: ids.length === 0,
  })

  const tickets =
    data?.activity_ticket.map(ticket => ({
      id: ticket.id,
      title: ticket.title,
      description: ticket.description || '',
      isPublished: ticket.is_published,
      startedAt: new Date(ticket.started_at),
      endedAt: new Date(ticket.ended_at),
      count: ticket.count,
      price: ticket.price,
      currencyId: ticket.currency_id,
      sessions: ticket.activity_session_tickets.map(session => ({
        id: session.activity_session.id,
        title: session.activity_session.title,
        description: session.activity_session.description || '',
        location: session.activity_session.location || '',
        onlineLink: session.activity_session.online_link_access?.online_link || '',
        startedAt: new Date(session.activity_session.started_at),
        endedAt: new Date(session.activity_session.ended_at),
        threshold: session.activity_session.threshold,
        type: session.activity_session_type,
        coverUrl: ticket.activity.cover_url || '',
        activityTitle: ticket.activity.title,
      })),
      activity: ticket.activity
        ? {
            id: ticket.activity.id,
            title: ticket.activity.title,
            coverUrl: ticket.activity.cover_url || '',
            categories: ticket.activity.activity_categories.map(category => ({
              id: category.id,
              name: category.category.name,
              position: category.position,
            })),
          }
        : null,
    })) || []

  return {
    loadingTickets: loading,
    errorTickets: error,
    tickets,
    refetchTickets: refetch,
  }
}

export const useActivityAttendance = (memberId: string, activityTicketId: string) => {
  const { loading, error, data, refetch } = useQuery<
    hasura.GET_ACTIVITY_ATTENDANCE,
    hasura.GET_ACTIVITY_ATTENDANCEVariables
  >(
    gql`
      query GET_ACTIVITY_ATTENDANCE($memberId: String!, $activityTicketId: uuid!) {
        activity_enrollment(where: { member_id: { _eq: $memberId }, activity_ticket_id: { _eq: $activityTicketId } }) {
          activity_session_id
          attended
        }
      }
    `,
    {
      variables: {
        memberId,
        activityTicketId,
      },
    },
  )

  const attendance: { [sessionId: string]: boolean } = {}

  data &&
    data.activity_enrollment.forEach(enrollment => {
      enrollment.attended && (attendance[enrollment.activity_session_id as string] = enrollment.attended)
    })

  return {
    loadingAttendance: loading,
    errorAttendance: error,
    attendance,
    refetchAttendance: refetch,
  }
}

export const useAttendSession = () => {
  const [attendActivitySession] = useMutation<hasura.ATTEND_ACTIVITY_SESSION, hasura.ATTEND_ACTIVITY_SESSIONVariables>(
    gql`
      mutation ATTEND_ACTIVITY_SESSION($orderProductId: uuid!, $activitySessionId: uuid!) {
        insert_activity_attendance(
          objects: { order_product_id: $orderProductId, activity_session_id: $activitySessionId }
        ) {
          affected_rows
        }
      }
    `,
  )

  const [leaveActivitySession] = useMutation(gql`
    mutation LEAVE_ACTIVITY_SESSION($orderProductId: uuid!, $activitySessionId: uuid!) {
      delete_activity_attendance(
        where: { order_product_id: { _eq: $orderProductId }, activity_session_id: { _eq: $activitySessionId } }
      ) {
        affected_rows
      }
    }
  `)

  return {
    attendActivitySession,
    leaveActivitySession,
  }
}
