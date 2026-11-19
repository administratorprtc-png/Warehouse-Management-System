import React from 'react'
import { Navigate, useLocation } from 'react-router-dom'
import { useAuth } from '../contexts/AuthContext'

interface Props {
  children: React.ReactNode
}

export function ProtectedRoute({ children }: Props) {
  const { session, loading } = useAuth()
  const location = useLocation()

  if (loading) {
    return (
      <div className="flex h-screen items-center justify-center bg-surface-subtle">
        <span className="material-symbols-rounded animate-spin text-primary-600 text-4xl">
          progress_activity
        </span>
      </div>
    )
  }

  if (!session) {
    return <Navigate to="/masuk" state={{ from: location }} replace />
  }

  return <>{children}</>
}
