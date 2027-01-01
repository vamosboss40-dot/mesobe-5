import { useQuery } from "@tanstack/react-query";
import { useState } from "react";

import { AdminShell, useAdminAccess } from "@/components/admin/AdminShell";
import { walletApi } from "@/lib/wallet";

type AdminUsers = {
  users: { telegramId: string; balance: number }[];
  total: number;
  page: number;
  pageSize: number;
};

export function meta() {
  return [
    { title: "Users · Mesobe Earn" },
    { name: "description", content: "View user MESOBE balances" },
  ];
}

export default function AdminUsersRoute() {
  const access = useAdminAccess();
  const [page, setPage] = useState(1);
  const [search, setSearch] = useState("");
  const users = useQuery({
    queryKey: ["admin-users", page, search],
    queryFn: () =>
      walletApi<AdminUsers>(
        `admin/users?page=${page}&search=${encodeURIComponent(search)}`,
      ),
    retry: false,
    enabled: access.data?.isAdmin === true,
  });
  const pageCount = Math.max(
    1,
    Math.ceil((users.data?.total ?? 0) / (users.data?.pageSize ?? 50)),
  );

  return (
    <AdminShell title="Users">
      <section className="admin-users-panel">
        <div className="admin-users-heading">
          <div>
            <h2>User balances</h2>
            <p>Current MESOBE wallet balance for each Telegram user.</p>
          </div>
          <strong>{users.data?.total.toLocaleString() ?? "—"} users</strong>
        </div>
        <label className="admin-search admin-users-search">
          <span className="sr-only">Search by Telegram user ID</span>
          <input
            value={search}
            maxLength={80}
            onChange={(event) => {
              setSearch(event.target.value);
              setPage(1);
            }}
            placeholder="Search Telegram user ID…"
          />
        </label>
        {users.isPending && <div className="admin-skeleton" role="status" />}
        {users.isError && (
          <div className="admin-notice admin-notice-error" role="alert">
            <strong>Could not load users</strong>
            <p>{users.error.message}</p>
          </div>
        )}
        {users.data && users.data.users.length === 0 && (
          <div className="admin-empty">
            <strong>No users found</strong>
            <span>Try a different Telegram user ID.</span>
          </div>
        )}
        {users.data && users.data.users.length > 0 && (
          <div className="admin-users-table-wrap">
            <table className="admin-users-table">
              <thead>
                <tr>
                  <th scope="col">Telegram user ID</th>
                  <th scope="col">MESOBE balance</th>
                </tr>
              </thead>
              <tbody>
                {users.data.users.map((user) => (
                  <tr key={user.telegramId}>
                    <td>{user.telegramId}</td>
                    <td>{user.balance.toLocaleString()} MESOBE</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        <div className="admin-users-pagination">
          <span>
            Page {page} of {pageCount}
          </span>
          <div>
            <button
              className="admin-button admin-button-secondary"
              type="button"
              disabled={page <= 1 || users.isFetching}
              onClick={() => setPage((current) => current - 1)}
            >
              Previous
            </button>
            <button
              className="admin-button admin-button-secondary"
              type="button"
              disabled={page >= pageCount || users.isFetching}
              onClick={() => setPage((current) => current + 1)}
            >
              Next
            </button>
          </div>
        </div>
      </section>
    </AdminShell>
  );
}
