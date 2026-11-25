import { BrowserRouter, Routes, Route, Navigate } from 'react-router-dom'
import { AuthProvider } from './contexts/AuthContext'
import { ProtectedRoute } from './components/ProtectedRoute'
import { ProfileDrawerProvider } from './components/ProfileDrawer'
import { LoginPage } from './pages/LoginPage'
import { DashboardPage } from './pages/DashboardPage'
import { HomePage } from './pages/HomePage'
import { LocatorPage } from './pages/LocatorPage'
import { QRPage } from './pages/QRPage'
import { AdminPage } from './pages/AdminPage'
import { ManageUsersPage } from './pages/ManageUsersPage'
import { TableDataPage } from './pages/TableDataPage'
import { QrTestPage } from './pages/QrTestPage'
import { SignUpPage } from './pages/SignUpPage'
import { ConfigNoticePage } from './pages/ConfigNoticePage'
import { isSupabaseConfigured } from './lib/supabase'

export default function App() {
  if (!isSupabaseConfigured && window.location.pathname !== '/qr-test') {
    return <ConfigNoticePage />
  }

  return (
    <BrowserRouter>
      <AuthProvider>
        <ProfileDrawerProvider>
          <Routes>
            {/* Public Login & Registration */}
            <Route path="/masuk" element={<LoginPage />} />
            <Route path="/daftar" element={<SignUpPage />} />
            <Route path="/qr-test" element={<QrTestPage />} />

            {/* Main Staff Dashboard: 3 Pages (IN/MOVE/OUT Buttons, OUT Scanner, Profile) */}
            <Route
              path="/"
              element={
                <ProtectedRoute>
                  <DashboardPage />
                </ProtectedRoute>
              }
            />

            {/* Locator List (dibuka saat pilih IN atau MOVE) */}
            <Route
              path="/locators"
              element={
                <ProtectedRoute>
                  <HomePage />
                </ProtectedRoute>
              }
            />

            {/* Locator Detail / Scanner Rak */}
            <Route
              path="/lokator/:id"
              element={
                <ProtectedRoute staffOnly>
                  <LocatorPage />
                </ProtectedRoute>
              }
            />

            <Route
              path="/lokator/:id/qr"
              element={
                <ProtectedRoute>
                  <QRPage />
                </ProtectedRoute>
              }
            />

            {/* Admin Routes */}
            <Route
              path="/admin"
              element={
                <ProtectedRoute requireAdmin>
                  <AdminPage />
                </ProtectedRoute>
              }
            />
            <Route
              path="/admin/pengguna"
              element={
                <ProtectedRoute requireAdmin>
                  <ManageUsersPage />
                </ProtectedRoute>
              }
            />
            <Route
              path="/admin/table-data"
              element={
                <ProtectedRoute requireAdmin>
                  <TableDataPage />
                </ProtectedRoute>
              }
            />

            {/* Fallback */}
            <Route path="*" element={<Navigate to="/" replace />} />
          </Routes>
        </ProfileDrawerProvider>
      </AuthProvider>
    </BrowserRouter>
  )
}
