import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from 'react'

import {
  sessionService,
  type AccessMatrix,
  type ProfileRole,
  type SimulatedUser,
} from '@/services/sessionService'

export type DashboardPeriod = 7 | 30 | 90

interface ProfileContextValue {
  profile: ProfileRole
  user: SimulatedUser | null
  access: AccessMatrix | null
  period: DashboardPeriod
  loading: boolean
  setProfile: (profile: ProfileRole) => Promise<void>
  setPeriod: (period: DashboardPeriod) => void
}

const ProfileContext = createContext<ProfileContextValue | null>(null)

export function ProfileProvider({ children }: { children: ReactNode }) {
  const [profile, setProfileState] = useState<ProfileRole>('gestor')
  const [user, setUser] = useState<SimulatedUser | null>(null)
  const [access, setAccess] = useState<AccessMatrix | null>(null)
  const [period, setPeriod] = useState<DashboardPeriod>(30)
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    let active = true
    async function loadSession() {
      try {
        const selected = await sessionService.getSelectedProfile()
        const [selectedUser, selectedAccess] = await Promise.all([
          sessionService.getUser(selected),
          sessionService.getAccess(selected),
        ])
        if (!active) return
        setProfileState(selected)
        setUser(selectedUser)
        setAccess(selectedAccess)
      } finally {
        if (active) setLoading(false)
      }
    }
    void loadSession()
    return () => {
      active = false
    }
  }, [])

  const setProfile = useCallback(async (nextProfile: ProfileRole) => {
    setLoading(true)
    try {
      const [selectedUser, selectedAccess] = await Promise.all([
        sessionService.selectProfile(nextProfile),
        sessionService.getAccess(nextProfile),
      ])
      setProfileState(nextProfile)
      setUser(selectedUser)
      setAccess(selectedAccess)
    } finally {
      setLoading(false)
    }
  }, [])

  const value = useMemo(
    () => ({ profile, user, access, period, loading, setProfile, setPeriod }),
    [profile, user, access, period, loading, setProfile],
  )

  return <ProfileContext.Provider value={value}>{children}</ProfileContext.Provider>
}

export function useProfile(): ProfileContextValue {
  const context = useContext(ProfileContext)
  if (!context) throw new Error('useProfile deve ser usado dentro de ProfileProvider.')
  return context
}
