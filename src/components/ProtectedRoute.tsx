import React from 'react'
import { Navigate, useLocation } from 'react-router-dom'
import { useAuth } from '../contexts/AuthContext'
import { PendingApprovalPage } from '../pages/PendingApprovalPage'

interface Props {
  children: React.ReactNode
  requireAdmin?: boolean
  staffOnly?: boolean
}

export function ProtectedRoute({ children, requireAdmin = false, staffOnly = false }: Props) {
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

  if (!session) {
    return <Navigate to="/login" state={{ from: location }} replace />
  }

  if (!user) {
    return <PendingApprovalPage />
  }

  if (!user.approved) {
    return <PendingApprovalPage />
  }

  if (requireAdmin && !user.isAdmin) {
    return <Navigate to="/" replace />
  }

  if (staffOnly && user.isAdmin) {
    return <Navigate to="/admin" replace />
  }

  return <>{children}</>
}
