import { Navigate, Route, Routes } from 'react-router-dom'
import RequireAuth from './components/RequireAuth'
import Layout from './components/Layout'
import Login from './pages/Login'
import ProjectList from './pages/ProjectList'
import ProjectLayout from './pages/project/ProjectLayout'
import Overview from './pages/project/Overview'
import Placeholder from './pages/Placeholder'
import ProfilePage from './pages/Profile'
import MeetingNotes from './pages/project/MeetingNotes'
import MomPage from './pages/project/MomPageLazy'
import DecisionHistory from './pages/project/DecisionHistory'
import KnowledgeSearch from './pages/project/KnowledgeSearch'
import AdminLayout from './pages/admin/AdminLayout'
import AdminOverview from './pages/admin/AdminOverview'
import AdminUsers from './pages/admin/AdminUsers'
import AISettings from './pages/admin/AISettings'
import AdminInvites from './pages/admin/AdminInvites'
import AdminServices from './pages/admin/AdminServices'

export default function App() {
  return (
    <Routes>
      <Route path="/login" element={<Login />} />

      <Route element={<RequireAuth />}>
        <Route element={<Layout />}>
          <Route index element={<Navigate to="/proyek" replace />} />
          <Route path="/proyek" element={<ProjectList />} />
          <Route path="/proyek/:id" element={<ProjectLayout />}>
            <Route index element={<Overview />} />
            {/* Daftar MoM; :momId membuka side peek di atas daftar */}
            <Route path="mom" element={<MeetingNotes />} />
            <Route path="mom/baru" element={<MomPage />} />
            <Route path="mom/:momId" element={<MeetingNotes />} />
            <Route path="mom/:momId/penuh" element={<MomPage />} />
            <Route path="keputusan" element={<DecisionHistory />} />
            <Route path="cari" element={<KnowledgeSearch />} />
            <Route path="handover" element={<Placeholder title="Handover" note="Segera hadir (Fase 2)." />} />
          </Route>
          <Route path="/profil" element={<ProfilePage />} />
          <Route path="/dashboard/admin" element={<AdminLayout />}>
            <Route index element={<AdminOverview />} />
            <Route path="user" element={<AdminUsers />} />
            <Route path="layanan" element={<AdminServices />} />
            <Route path="ai" element={<AISettings />} />
            <Route path="undangan" element={<AdminInvites />} />
          </Route>
          <Route path="/pengaturan" element={<Navigate to="/dashboard/admin/ai" replace />} />
          <Route path="/panduan" element={<Placeholder title="Panduan" note="Cara menulis MoM yang baik." />} />
        </Route>
      </Route>

      <Route path="*" element={<Navigate to="/proyek" replace />} />
    </Routes>
  )
}
