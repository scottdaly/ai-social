import { useState, useRef, useEffect } from 'react'
import { useAuth } from '../contexts/auth'
import Menu, { type MenuSection } from './Menu'

type User = { id: string; email: string; avatarUrl?: string | null }

interface AvatarProps {
  user: User
}

export default function Avatar({ user }: AvatarProps) {
  const [isMenuOpen, setIsMenuOpen] = useState(false)
  const containerRef = useRef<HTMLDivElement>(null)
  const { logout } = useAuth()

  // Close menu when clicking outside
  useEffect(() => {
    function handleClickOutside(event: MouseEvent) {
      if (containerRef.current && !containerRef.current.contains(event.target as Node)) {
        setIsMenuOpen(false)
      }
    }

    if (isMenuOpen) {
      document.addEventListener('mousedown', handleClickOutside)
    }

    return () => {
      document.removeEventListener('mousedown', handleClickOutside)
    }
  }, [isMenuOpen])

  // Get user initials for avatar
  const getInitials = (email: string) => {
    const name = email.split('@')[0]
    return name.slice(0, 2).toUpperCase()
  }

  const handleLogout = async () => {
    await logout()
  }

  function hash32(s: string) {
    let h = 2166136261
    for (let i = 0; i < s.length; i++) h = (h ^ s.charCodeAt(i)) * 16777619
    return (h >>> 0) % 360
  }

  function gradientFor(seed: string) {
    const h1 = hash32(seed)
    const h2 = (h1 + 40) % 360
    // Use pleasant, accessible saturation/lightness
    const c1 = `hsl(${h1} 75% 55%)`
    const c2 = `hsl(${h2} 75% 45%)`
    return `linear-gradient(135deg, ${c1}, ${c2})`
  }

  const menuSections: MenuSection[] = [
    {
      header: {
        title: user.email,
        subtitle: 'Signed in'
      },
      items: []
    },
    {
      items: [
        {
          type: 'link',
          label: 'Profile',
          href: '/profile'
        },
        {
          type: 'link',
          label: 'Settings',
          href: '/settings'
        }
      ]
    },
    {
      items: [
        {
          type: 'button',
          label: 'Sign out',
          onClick: handleLogout,
          variant: 'danger'
        }
      ]
    }
  ]

  return (
    <div ref={containerRef} className="relative">
      <button
        onClick={() => setIsMenuOpen(!isMenuOpen)}
        className="w-8 h-8 rounded-full flex items-center justify-center text-xs font-medium hover:opacity-90 transition-opacity text-white shadow-sm overflow-hidden"
        style={{ backgroundImage: gradientFor(user.email) }}
        aria-label="User menu"
      >
        {(
          <img
            src={user.avatarUrl || '/avatar-placeholder.svg'}
            alt=""
            className="w-full h-full object-cover"
            onError={(e) => {
              const img = e.currentTarget as HTMLImageElement
              if (!img.src.endsWith('/avatar-placeholder.svg')) img.src = '/avatar-placeholder.svg'
            }}
          />
        )}
      </button>

      {isMenuOpen && (
        <Menu 
          sections={menuSections}
          onClose={() => setIsMenuOpen(false)} 
        />
      )}
    </div>
  )
}
