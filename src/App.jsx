import { BrowserRouter, Routes, Route, Navigate } from 'react-router-dom'
import Layout from './components/Layout'
import Dashboard from './pages/Dashboard'
import QueryBuilder from './pages/QueryBuilder'
import TransformationWorkbench from './pages/TransformationWorkbench'
import ComparisonView from './pages/ComparisonView'
import FileCompare from './pages/FileCompare'
import BusinessImpact from './pages/BusinessImpact'
import DataModel from './pages/DataModel'
import UserManual from './pages/UserManual'

export default function App() {
  return (
    <BrowserRouter>
      <Routes>
        <Route path="/" element={<Layout />}>
          <Route index element={<Navigate to="/dashboard" replace />} />
          <Route path="dashboard"   element={<Dashboard />} />
          <Route path="query"       element={<QueryBuilder />} />
          <Route path="transform"   element={<TransformationWorkbench />} />
          <Route path="compare"      element={<ComparisonView />} />
          <Route path="file-compare" element={<FileCompare />} />
          <Route path="impact"       element={<BusinessImpact />} />
          <Route path="data-model"   element={<DataModel />} />
          <Route path="manual"       element={<UserManual />} />
        </Route>
      </Routes>
    </BrowserRouter>
  )
}
