// Resolves Azure OpenAI config from Key Vault env vars (primary)
// or localStorage (local dev fallback)
export function getAzureConfig() {
  const key        = import.meta.env.VITE_AZURE_OPENAI_KEY?.trim()      || localStorage.getItem('dqa_azure_key')      || ''
  const endpoint   = import.meta.env.VITE_AZURE_OPENAI_ENDPOINT?.trim() || localStorage.getItem('dqa_azure_endpoint') || ''
  const deployment = import.meta.env.VITE_AZURE_OPENAI_DEPLOYMENT?.trim() || localStorage.getItem('dqa_azure_deployment') || 'gpt-4o-mini'
  return { key, endpoint, deployment }
}

export function isConfigFromVault() {
  return !!(import.meta.env.VITE_AZURE_OPENAI_KEY?.trim() && import.meta.env.VITE_AZURE_OPENAI_ENDPOINT?.trim())
}

export function saveLocalConfig(key, endpoint, deployment) {
  localStorage.setItem('dqa_azure_key', key)
  localStorage.setItem('dqa_azure_endpoint', endpoint)
  localStorage.setItem('dqa_azure_deployment', deployment)
}
