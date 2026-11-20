import React from 'react'
import { Navigate, useLocation } from 'react-router-dom'
import { useAuth } from '../contexts/AuthContext'

interface Props {
  children: React.ReactNode
  requireAdmin?: boolean
}

export function ProtectedRoute({ children, requireAdmin = false }: Props) {
  const { session, loading, user } = useAuth()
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

  if (!session || !user) {
    return <Navigate to="/masuk" state={{ from: location }} replace />
  }

  if (requireAdmin && !user.isAdmin) {
    return <Navigate to="/" replace />
  }

  return <>{children}</>
}
