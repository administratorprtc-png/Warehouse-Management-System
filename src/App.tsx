import { BrowserRouter, Routes, Route, Navigate } from 'react-router-dom'
import { AuthProvider } from './contexts/AuthContext'
import { ProtectedRoute } from './components/ProtectedRoute'
import { AdminLayout } from './components/AdminLayout'
import { ProfileDrawerProvider } from './components/ProfileDrawer'
import { LoginPage } from './pages/LoginPage'
import { DashboardPage } from './pages/DashboardPage'
import { HomePage } from './pages/HomePage'
import { LocatorPage } from './pages/LocatorPage'
import { QRPage } from './pages/QRPage'
import { AdminPage } from './pages/AdminPage'
import { DaftarMdPage } from './pages/DaftarMdPage'
import { ManageUsersPage } from './pages/ManageUsersPage'
import { InventoryPage } from './pages/InventoryPage'
import { LogOutputPage } from './pages/LogOutputPage'
import { BuatLabelPage } from './pages/BuatLabelPage'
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

            {/* Admin Routes (shared persistent sidebar layout) */}
            <Route
              element={
                <ProtectedRoute requireAdmin>
                  <AdminLayout />
                </ProtectedRoute>
              }
            >
              <Route path="/admin" element={<AdminPage />} />
              <Route path="/admin/table-data" element={<Navigate to="/admin/inventory" replace />} />
              <Route path="/admin/inventory" element={<InventoryPage />} />
              <Route path="/admin/log" element={<LogOutputPage />} />
              <Route path="/admin/log-output" element={<Navigate to="/admin/log" replace />} />
              <Route path="/admin/buat-label" element={<BuatLabelPage />} />
              <Route path="/admin/md" element={<DaftarMdPage />} />
              <Route path="/admin/pengguna" element={<ManageUsersPage />} />
            </Route>

            {/* Fallback */}
            <Route path="*" element={<Navigate to="/" replace />} />
          </Routes>
        </ProfileDrawerProvider>
      </AuthProvider>
    </BrowserRouter>
  )
}
