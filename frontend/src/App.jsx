import BookStackLoader from './components/BookStackLoader';
import { BrowserRouter as Router, Routes, Route, Navigate } from 'react-router-dom';
import { Toaster } from 'react-hot-toast';
import { AuthProvider } from './context/AuthContext';
import { useAuth } from './context/useAuth';
import Layout from './components/Layout';
import Login from './pages/Login';
import Dashboard from './pages/Admin/Dashboard';
import StudentDashboard from './pages/StudentDashboard';
import TeacherDashboard from './pages/TeacherDashboard';
import Students from './pages/Students';
import Teachers from './pages/Admin/Teachers';
import Branches from './pages/Admin/Branches';
import Fees from './pages/Admin/Fees';
import AdminConsole from './pages/Admin/AdminConsole';
import AdminTimetable from './pages/Admin/Timetable';
import AdminCertificates from './pages/Admin/Certificates';
import NoticeBoard from './pages/NoticeBoard';
import TeacherTimetable from './pages/Teacher/Timetable';
import TeacherOnlineQuiz from './pages/Teacher/OnlineQuiz';
import QuizCreate from './pages/Teacher/QuizCreate';
import QuizResults from './pages/Teacher/QuizResults';
import StudentOnlineQuiz from './pages/Student/OnlineQuiz';
import StudentTimetable from './pages/Student/Timetable';
import AttemptQuiz from './pages/Student/AttemptQuiz';
import CertificateMarks from './pages/Student/CertificateMarks';
import Attendance from './pages/Attendance';
import MyFees from './pages/MyFees';
import MyAttendance from './pages/MyAttendance';
import CreateClass from './pages/CreateClass';
import Marks from './pages/Marks';
import ResetPassword from './pages/ResetPassword';

function ProtectedRoute({ children, roles }) {
  const { user, loading } = useAuth();
  if (loading) return <div className="page-loading"><BookStackLoader /></div>;
  if (!user) return <Navigate to="/login" replace />;
  if (roles && !roles.includes(user.role)) return <Navigate to="/dashboard" replace />;
  return children;
}

function AppRoutes() {
  const { user } = useAuth();
  return (
    <Routes>
      <Route path="/login" element={user ? <Navigate to="/dashboard" /> : <Login />} />
      <Route element={<ProtectedRoute><Layout /></ProtectedRoute>}>
        <Route path="/dashboard" element={<Dashboard />} />
        <Route path="/student-dashboard" element={<ProtectedRoute roles={['student']}><StudentDashboard /></ProtectedRoute>} />
        <Route path="/teacher-dashboard" element={<ProtectedRoute roles={['teacher']}><TeacherDashboard /></ProtectedRoute>} />
        <Route path="/students" element={<ProtectedRoute roles={['admin', 'teacher']}><Students /></ProtectedRoute>} />
        <Route path="/teachers" element={<ProtectedRoute roles={['admin']}><Teachers /></ProtectedRoute>} />
        <Route path="/branches" element={<ProtectedRoute roles={['admin']}><Branches /></ProtectedRoute>} />
        <Route path="/fees" element={<ProtectedRoute roles={['admin']}><Fees /></ProtectedRoute>} />
        <Route path="/admin-console" element={<ProtectedRoute roles={['admin']}><AdminConsole /></ProtectedRoute>} />
        <Route path="/timetable" element={<ProtectedRoute roles={['admin']}><AdminTimetable /></ProtectedRoute>} />
        <Route path="/certificates" element={<ProtectedRoute roles={['admin']}><AdminCertificates /></ProtectedRoute>} />
        <Route path="/notice-board" element={<ProtectedRoute roles={['admin', 'teacher', 'student']}><NoticeBoard /></ProtectedRoute>} />
        <Route path="/teacher-timetable" element={<ProtectedRoute roles={['teacher']}><TeacherTimetable /></ProtectedRoute>} />
        <Route path="/teacher-quizzes" element={<ProtectedRoute roles={['teacher']}><TeacherOnlineQuiz /></ProtectedRoute>} />
        <Route path="/teacher-quizzes/create" element={<ProtectedRoute roles={['teacher']}><QuizCreate /></ProtectedRoute>} />
        <Route path="/teacher-quizzes/edit/:id" element={<ProtectedRoute roles={['teacher']}><QuizCreate /></ProtectedRoute>} />
        <Route path="/teacher-quizzes/:id/results" element={<ProtectedRoute roles={['teacher']}><QuizResults /></ProtectedRoute>} />
        <Route path="/student-timetable" element={<ProtectedRoute roles={['student']}><StudentTimetable /></ProtectedRoute>} />
        <Route path="/student-quizzes" element={<ProtectedRoute roles={['student']}><StudentOnlineQuiz /></ProtectedRoute>} />
        <Route path="/student-quizzes/:id/attempt" element={<ProtectedRoute roles={['student']}><AttemptQuiz /></ProtectedRoute>} />
        <Route path="/certificates-marks" element={<ProtectedRoute roles={['student']}><CertificateMarks /></ProtectedRoute>} />
        <Route path="/attendance" element={<ProtectedRoute roles={['admin', 'teacher']}><Attendance /></ProtectedRoute>} />
        <Route path="/my-fees" element={<ProtectedRoute roles={['student']}><MyFees /></ProtectedRoute>} />
        <Route path="/my-attendance" element={<ProtectedRoute roles={['student']}><MyAttendance /></ProtectedRoute>} />
        <Route path="/create-class" element={<ProtectedRoute roles={['teacher']}><CreateClass /></ProtectedRoute>} />
        <Route path="/marks" element={<ProtectedRoute roles={['teacher', 'admin']}><Marks /></ProtectedRoute>} />
      </Route>
      <Route path="/reset-password/:token" element={<ResetPassword />} />
      <Route path="*" element={<Navigate to="/dashboard" replace />} />
    </Routes>
  );
}

export default function App() {
  return (
    <AuthProvider>
      <Router>
        <Toaster position="top-right" toastOptions={{ duration: 3000, style: { borderRadius: '10px', background: '#1e293b', color: '#fff' } }} />
        <AppRoutes />
      </Router>
    </AuthProvider>
  );
}
