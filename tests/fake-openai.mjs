const realFetch = globalThis.fetch
globalThis.fetch = async (url, options) => {
  if (url !== 'https://api.openai.com/v1/chat/completions') return realFetch(url, options)
  const input = JSON.parse(JSON.parse(options.body).messages[1].content)
  if (input.some(row => Object.keys(row).sort().join(',') !== 'eligible,id')) {
    throw new Error('AI input must exclude source remarks and personal data.')
  }
  const themes = Object.fromEntries(input.map(row => [row.id, row.eligible[0]]))
  return Response.json({ choices: [{ message: { content: JSON.stringify({ themes }) } }],
    usage: { prompt_tokens: 90, completion_tokens: 20 } })
}
