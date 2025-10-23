import { useState } from 'react'
import { useAuth } from '../contexts/auth'
import { Link } from 'react-router-dom'
import Modal from '../components/Modal'
import { apiFetch } from '../http'

export default function AccountSettings() {
  const { user } = useAuth()
  const [showDeleteModal, setShowDeleteModal] = useState(false)

  return (
    <div className="p-6 max-w-4xl mx-auto">
      <div className="mb-6">
        <nav className="text-sm text-muted-foreground mb-4">
          <Link to="/" className="hover:text-foreground">Home</Link>
          <span className="mx-2">/</span>
          <span>Account Settings</span>
        </nav>
        <h1 className="text-3xl font-bold text-foreground">Account Settings</h1>
        <p className="text-muted-foreground mt-2">Manage your account preferences.</p>
      </div>

      <div className="space-y-8">
        {/* Profile Section */}
        <div className="bg-card text-card-foreground rounded-lg shadow-md p-6">
          <h2 className="text-xl font-semibold mb-6">Profile Information</h2>
          <div className="space-y-4">
            <div>
              <label className="block text-sm font-medium text-muted-foreground mb-2">
                Email Address
              </label>
              <p className="text-foreground">{user?.email}</p>
              <p className="text-sm text-muted-foreground mt-1">
                Signed in with Google. To change your email, update it in your Google account.
              </p>
            </div>

            <div>
              <label className="block text-sm font-medium text-muted-foreground mb-2">
                Account Status
              </label>
              <span className="inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-medium bg-green-100 text-green-800">
                Active
              </span>
            </div>
          </div>
        </div>

        {/* Danger Zone */}
        <div className="bg-card text-card-foreground rounded-lg shadow-md p-6">
          <h2 className="text-xl font-semibold text-red-600 mb-4">Danger Zone</h2>
          <p className="text-muted-foreground mb-4">
            Once you delete your account, there is no going back. Please be certain.
          </p>
          <button
            className="bg-red-600 text-white px-4 py-2 rounded hover:bg-red-700 transition-colors"
            onClick={() => setShowDeleteModal(true)}
          >
            Delete Account
          </button>

          {/* Delete confirmation modal */}
          <Modal
            isOpen={showDeleteModal}
            onClose={() => setShowDeleteModal(false)}
            title="Delete account?"
            size="sm"
          >
            <p className="text-foreground mb-6">
              This action cannot be undone. All of your data will be permanently removed.
            </p>
            <div className="flex justify-end space-x-3">
              <button
                className="border border-border px-4 py-2 rounded hover:bg-muted transition-colors"
                onClick={() => setShowDeleteModal(false)}
              >
                Cancel
              </button>
              <button
                className="bg-red-600 text-white px-4 py-2 rounded hover:bg-red-700 transition-colors"
                onClick={async () => {
                  try {
                    await apiFetch('/api/account', { method: 'DELETE' })
                  } catch {}
                  window.location.href = '/' // redirect to home (session is gone)
                }}
              >
                Yes, delete
              </button>
            </div>
          </Modal>
        </div>

        {/* Appearance */}
        <div className="bg-card text-card-foreground rounded-lg shadow-md p-6">
          <h2 className="text-xl font-semibold mb-4">Appearance</h2>
          <ThemePicker />
        </div>
      </div>
    </div>
  )
}

import { useEffect } from 'react'
import { applyTheme, getThemePref, setThemePref, listenSystem } from '../state/theme'

function ThemePicker() {
  const [pref, setPref] = useState<'system'|'light'|'dark'>(getThemePref())

  useEffect(() => {
    applyTheme(pref)
    const off = listenSystem(pref, (eff) => {
      // update immediately when system changes and pref is system
      if (pref === 'system') applyTheme('system')
    })
    return off
  }, [pref])

  function update(p: 'system' | 'light' | 'dark') {
    setPref(p)
    setThemePref(p)
  }

  const options: { label: string; value: 'system'|'light'|'dark' }[] = [
    { label: 'System', value: 'system' },
    { label: 'Light', value: 'light' },
    { label: 'Dark', value: 'dark' },
  ]

  return (
    <div className="space-y-3">
      <div className="flex gap-2">
        {options.map(o => (
          <button
            key={o.value}
            onClick={() => update(o.value)}
            className={(pref === o.value ? 'ring-2 ring-blue-400 ' : '') + 'px-3 py-1.5 rounded bg-muted text-foreground'}
          >
            {o.label}
          </button>
        ))}
      </div>
      <div className="grid grid-cols-2 gap-4 mt-2">
        <div className="rounded border border-border p-3 bg-card">
          <div className="h-2 w-20 bg-muted rounded mb-2" />
          <div className="h-24 bg-muted rounded" />
        </div>
        <div className="rounded border border-border p-3 bg-card">
          <div className="h-2 w-20 bg-muted rounded mb-2" />
          <div className="h-24 bg-muted rounded" />
        </div>
      </div>
    </div>
  )
}
