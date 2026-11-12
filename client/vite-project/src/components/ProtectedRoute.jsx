import { Navigate, Outlet, useLocation } from "react-router-dom";
import { useAuth } from "../context/AuthContext";
import PageLoader from "./Loader/PageLoader";
export default function ProtectedRoute({ roles }) {
  const { user, checking } = useAuth();
  const location = useLocation();
  if (checking) return <PageLoader />;
  if (!user) return <Navigate to="/login" replace state={{ from: location }} />;
  if (roles && !roles.includes(user.role)) return <Navigate to={dashboardFor(user.role)} replace />;
  return <Outlet />;
}
const dashboardFor=role=>role==="Admin"?"/admin/dashboard":role==="Seller"?"/seller/dashboard":role==="Support"?"/support/dashboard":role==="Manufacturer"?"/manufacturer/profile":"/customer/home";
