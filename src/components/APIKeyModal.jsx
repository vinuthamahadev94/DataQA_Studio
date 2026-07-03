import { useState } from 'react'
import { X, Eye, EyeOff, CheckCircle, ShieldCheck, Lock, Key } from 'lucide-react'
import { getAzureConfig, isConfigFromVault, saveLocalConfig } from '../lib/apiKey'

export default function APIKeyModal({ onClose }) {
  const fromVault = isConfigFromVault()
  const cfg = getAzureConfig()

  const [key,        setKey]        = useState(fromVault ? '' : cfg.key)
  const [endpoint,   setEndpoint]   = useState(fromVault ? '' : cfg.endpoint)
  const [deployment, setDeployment] = useState(fromVault ? cfg.deployment : cfg.deployment)
  const [showKey,    setShowKey]    = useState(false)
  const [saved,      setSaved]      = useState(false)

  const save = () => {
    saveLocalConfig(key.trim(), endpoint.trim(), deployment.trim())
    setSaved(true)
    setTimeout(onClose, 800)
  }

  return (
    <div className="fixed inset-0 bg-black/60 backdrop-blur-sm z-50 flex items-center justify-center">
      <div className="panel w-[460px] shadow-2xl">
        <div className="panel-header">
          <span className="flex items-center gap-2">
            <Key size={12} className="text-accent-blue" />
            Azure OpenAI Configuration
          </span>
          <button onClick={onClose} className="text-gray-500 hover:text-gray-300">
            <X size={14} />
          </button>
        </div>
        <div className="p-5 space-y-4">

          {/* Key Vault status */}
          {fromVault ? (
            <div className="flex items-start gap-3 px-3 py-3 rounded-lg bg-accent-green/10 border border-accent-green/25">
              <ShieldCheck size={16} className="text-accent-green flex-shrink-0 mt-0.5" />
              <div>
                <div className="text-xs font-semibold text-accent-green">Connected via Azure Key Vault</div>
                <div className="text-[11px] text-gray-400 mt-1 leading-relaxed space-y-0.5">
                  <div>Key → <span className="font-mono text-gray-300">gpt-5-4-mini-dev-api-key</span></div>
                  <div>Endpoint → <span className="font-mono text-gray-300">AOAI-ENDPOINT-EASTUS2</span></div>
                  <div>Deployment → <span className="font-mono text-gray-300">{cfg.deployment}</span></div>
                </div>
              </div>
            </div>
          ) : (
            <div className="flex items-start gap-2 px-3 py-2.5 rounded-lg bg-accent-orange/10 border border-accent-orange/20">
              <Lock size={13} className="text-accent-orange mt-0.5 flex-shrink-0" />
              <p className="text-[11px] text-gray-400 leading-relaxed">
                Key Vault env vars not detected. Enter credentials manually for local development.
              </p>
            </div>
          )}

          {/* Manual entry — only when not from vault */}
          {!fromVault && (
            <>
              <div>
                <label className="block text-[11px] font-medium text-gray-400 mb-1.5">
                  API Key <span className="text-gray-600">— Key Vault: gpt-5-4-mini-dev-api-key</span>
                </label>
                <div className="relative">
                  <input
                    type={showKey ? 'text' : 'password'}
                    value={key}
                    onChange={e => setKey(e.target.value)}
                    placeholder="••••••••••••••••"
                    className="w-full bg-surface-900 border border-surface-600 rounded px-3 py-2 text-xs font-mono text-gray-200 focus:outline-none focus:border-accent-blue/50 pr-9"
                  />
                  <button
                    onClick={() => setShowKey(s => !s)}
                    className="absolute right-2 top-1/2 -translate-y-1/2 text-gray-500 hover:text-gray-300"
                  >
                    {showKey ? <EyeOff size={13} /> : <Eye size={13} />}
                  </button>
                </div>
              </div>

              <div>
                <label className="block text-[11px] font-medium text-gray-400 mb-1.5">
                  Endpoint <span className="text-gray-600">— Key Vault: AOAI-ENDPOINT-EASTUS2</span>
                </label>
                <input
                  type="text"
                  value={endpoint}
                  onChange={e => setEndpoint(e.target.value)}
                  placeholder="https://your-resource.openai.azure.com"
                  className="w-full bg-surface-900 border border-surface-600 rounded px-3 py-2 text-xs font-mono text-gray-200 focus:outline-none focus:border-accent-blue/50"
                />
              </div>

              <div>
                <label className="block text-[11px] font-medium text-gray-400 mb-1.5">
                  Deployment name
                </label>
                <input
                  type="text"
                  value={deployment}
                  onChange={e => setDeployment(e.target.value)}
                  placeholder="gpt-4o-mini"
                  className="w-full bg-surface-900 border border-surface-600 rounded px-3 py-2 text-xs font-mono text-gray-200 focus:outline-none focus:border-accent-blue/50"
                />
              </div>
            </>
          )}

          {/* Env var reference */}
          <div className="px-2.5 py-2 rounded bg-surface-700/60 border border-surface-600 text-[10px] text-gray-500 space-y-0.5 font-mono">
            <div>VITE_AZURE_OPENAI_KEY       → gpt-5-4-mini-dev-api-key</div>
            <div>VITE_AZURE_OPENAI_ENDPOINT  → AOAI-ENDPOINT-EASTUS2</div>
            <div>VITE_AZURE_OPENAI_DEPLOYMENT → gpt-4o-mini</div>
          </div>

          <div className="flex justify-end gap-2 pt-1">
            <button onClick={onClose} className="btn-ghost">Close</button>
            {!fromVault && (
              <button onClick={save} disabled={!key || !endpoint} className="btn-primary disabled:opacity-40">
                {saved ? <CheckCircle size={12} /> : <Key size={12} />}
                {saved ? 'Saved!' : 'Save'}
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  )
}
