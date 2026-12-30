import { useQuery } from "@tanstack/react-query";
import { NavLink } from "react-router";
import { IconShield } from "@tabler/icons-react";

import { walletApi } from "@/lib/wallet";

export function AdminNavLink() {
  const me = useQuery({
    queryKey: ["admin-me"],
    queryFn: () => walletApi<{ isAdmin: boolean }>("admin/me"),
    retry: false,
    staleTime: Infinity,
  });

  if (!me.data?.isAdmin) return null;

  return (
    <NavLink to="/admin" className={({ isActive }) => (isActive ? "selected" : undefined)}>
      <IconShield size={23} stroke={1.8} />
      <span>Admin</span>
    </NavLink>
  );
}
