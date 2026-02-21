import React from 'react'
import { BrowserRouter, Routes, Route, Navigate } from 'react-router-dom'
import { AuthProvider } from './contexts/AuthContext'
import ProtectedRoute from './components/ProtectedRoute'
import LoginPage from './pages/LoginPage'
import PatientDashboard from './pages/PatientDashboard'
import PatientHistory from './pages/PatientHistory'

export default function App() {
    return (
        <AuthProvider>
            <BrowserRouter>
                <Routes>
                    {/* Public */}
                    <Route path="/login" element={<LoginPage />} />

                    {/* Patient routes */}
                    <Route path="/patient" element={
                        <ProtectedRoute requiredRole="patient"><PatientDashboard /></ProtectedRoute>
                    } />
                    <Route path="/patient/history" element={
                        <ProtectedRoute requiredRole="patient"><PatientHistory /></ProtectedRoute>
                    } />

                    {/* Default */}
                    <Route path="/" element={<Navigate to="/login" replace />} />
                    <Route path="*" element={<Navigate to="/login" replace />} />
                </Routes>
            </BrowserRouter>
        </AuthProvider>
    )
}
