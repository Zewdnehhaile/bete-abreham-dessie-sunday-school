/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */
import { useEffect, useState } from 'react';
import { AdminPortal } from './pages/AdminPortal';
import { ParentPortal } from './pages/ParentPortal';
import { PublicSite } from './pages/PublicSite';

function normalizePath(p: string): string {
  const cleaned = p.trim().replace(/\/+$/, '');
  return cleaned || '/';
}

export default function App() {
  const [pathname, setPathname] = useState(() => normalizePath(window.location.pathname));

  useEffect(() => {
    const onPop = () => setPathname(normalizePath(window.location.pathname));
    window.addEventListener('popstate', onPop);
    return () => window.removeEventListener('popstate', onPop);
  }, []);

  const adminPath = normalizePath(import.meta.env.VITE_ADMIN_PATH || '/dbk50-staff-gate');
  const parentPath = normalizePath(import.meta.env.VITE_PARENT_PATH || '/ba-family-gate');

  if (pathname === adminPath) {
    return <AdminPortal />;
  }
  if (pathname === parentPath) {
    return <ParentPortal />;
  }

  return <PublicSite />;
}
