export default defineEventHandler((event) => {
  setResponseStatus(event, 503)

  return {
    outcome: 'signaling-unavailable',
  }
})
