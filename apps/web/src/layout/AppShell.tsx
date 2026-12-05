import { BellOutlined, LogoutOutlined, MenuFoldOutlined, MenuOutlined, MenuUnfoldOutlined, MobileOutlined, SearchOutlined, UserOutlined } from '@ant-design/icons';
import { useQuery } from '@tanstack/react-query';
import { Avatar, Badge, Breadcrumb, Button, Drawer, Dropdown, Grid, Input, Layout, Menu, Popover, Tag, Typography } from 'antd';
import { useMemo, useState, type ReactNode } from 'react';
import { Link, Outlet, useLocation, useNavigate } from 'react-router-dom';
import { BUILT_PHASE, formatDateTime, type MenuGroup } from '@tharai/shared';
import { api } from '../api/client';
import { useAuth } from '../auth/AuthContext';
import { menuIcon } from './icons';
import { BrandLogo, BrandMark } from '../components/Brand';

const { Sider, Header, Content } = Layout;

/** Find the menu leaf whose path best matches the URL (longest prefix) */
export function useCurrentLeaf(menu: MenuGroup[] | undefined) {
  const { pathname } = useLocation();
  return useMemo(() => {
    let best: { group: MenuGroup; leaf: MenuGroup['children'][number] } | null = null;
    for (const g of menu ?? [])
      for (const c of g.children)
        if ((pathname === c.path || pathname.startsWith(c.path + '/')) && (!best || c.path.length > best.leaf.path.length)) best = { group: g, leaf: c };
    return best;
  }, [menu, pathname]);
}

function SideMenu({ onNavigate, collapsed }: { onNavigate?: () => void; collapsed?: boolean }) {
  const { me, can } = useAuth();
  const [q, setQ] = useState('');
  const navigate = useNavigate();
  const current = useCurrentLeaf(me?.menu);
  const [open, setOpen] = useState<string[]>(current ? [current.group.key] : []);

  const items = useMemo(() => {
    const needle = q.trim().toLowerCase();
    return (me?.menu ?? [])
      .map((g) => {
        const children = g.children.filter((c) => can(c.key) && (!needle || c.label.toLowerCase().includes(needle) || g.label.toLowerCase().includes(needle)));
        if (!children.length) return null;
        if (g.children.length === 1 && g.key === 'home') return { key: children[0].path, icon: menuIcon(g.icon), label: children[0].label };
        return {
          key: g.key,
          icon: menuIcon(g.icon),
          label: g.label,
          children: children.map((c) => ({ key: c.path, label: c.phase > BUILT_PHASE ? <span>{c.label} <Tag style={{ marginLeft: 4, fontSize: 10, lineHeight: '16px', padding: '0 4px' }}>P{c.phase}</Tag></span> : c.label })),
        };
      })
      .filter(Boolean) as any[];
  }, [me, can, q]);

  return (
    <div style={{ display: 'flex', flexDirection: 'column', height: '100%' }}>
      <Link to="/dashboard" style={{ display: 'flex', alignItems: 'center', gap: 10, padding: collapsed ? '16px 20px' : '16px 18px', color: '#fff' }}>
        {collapsed ? (
          <BrandMark size={34} />
        ) : (
          <div style={{ lineHeight: 1.15 }}>
            <BrandLogo height={24} />
            <div style={{ fontSize: 11, letterSpacing: 1.6, opacity: 0.7, marginTop: 7, textTransform: 'uppercase' }}>Fleet management</div>
          </div>
        )}
      </Link>
      {!collapsed && (
        <div style={{ padding: '0 12px 8px' }}>
          <Input allowClear size="small" prefix={<SearchOutlined />} placeholder="Search menu" value={q} onChange={(e) => setQ(e.target.value)} />
        </div>
      )}
      <div style={{ flex: 1, overflowY: 'auto' }}>
        <Menu
          theme="dark"
          mode="inline"
          items={items}
          selectedKeys={current ? [current.leaf.path] : []}
          openKeys={q ? items.map((i: any) => i.key) : open}
          onOpenChange={(k) => setOpen(k as string[])}
          onClick={(e) => {
            navigate(e.key);
            onNavigate?.();
          }}
        />
      </div>
      {!collapsed && me && (
        <div style={{ padding: 12, borderTop: '1px solid rgba(255,255,255,0.08)', color: 'rgba(255,255,255,0.85)', display: 'flex', gap: 10, alignItems: 'center' }}>
          <Avatar style={{ background: '#1677ff' }}>{me.user.name.charAt(0)}</Avatar>
          <div style={{ minWidth: 0, lineHeight: 1.25 }}>
            <div style={{ fontWeight: 600, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{me.company?.name}</div>
            <div style={{ fontSize: 11, opacity: 0.7 }}>
              {me.user.role} · v{me.app.version}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

function StatusPill() {
  const health = useQuery({
    queryKey: ['health'],
    queryFn: async () => (await api.get('/health')).data,
    refetchInterval: 60_000,
    retry: false,
  });
  const ok = health.isSuccess;
  return (
    <Tag color={ok ? 'success' : health.isLoading ? 'default' : 'error'} style={{ borderRadius: 12, marginInlineEnd: 0 }}>
      <span style={{ display: 'inline-block', width: 7, height: 7, borderRadius: 4, background: ok ? '#52c41a' : '#ff4d4f', marginRight: 6 }} />
      {ok ? 'Online' : health.isLoading ? 'Connecting' : 'Offline'} · GPS —
    </Tag>
  );
}

const SEV_COLOR: Record<string, string> = { LOW: '#52c41a', MEDIUM: '#1677ff', HIGH: '#fa8c16', CRITICAL: '#f5222d' };

/** Bell: unread count + latest alerts (refreshes every minute) */
function NotificationBell() {
  const navigate = useNavigate();
  const [open, setOpen] = useState(false);
  const q = useQuery({ queryKey: ['notifications'], queryFn: async () => (await api.get('/notifications', { params: { limit: 15 } })).data, refetchInterval: 60_000 });
  const read = async (n: any) => {
    if (!n.readAt) await api.post(`/notifications/${n.id}/read`).catch(() => undefined);
    q.refetch();
    setOpen(false);
    if (n.link) navigate(n.link);
  };
  return (
    <Popover
      open={open}
      onOpenChange={setOpen}
      trigger="click"
      placement="bottomRight"
      title={
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
          <span>Notifications</span>
          <span>
            <Button size="small" type="link" onClick={async () => { await api.post('/notifications/read-all'); q.refetch(); }}>Mark all read</Button>
            <Button size="small" type="link" onClick={() => { setOpen(false); navigate('/notifications'); }}>See all</Button>
          </span>
        </div>
      }
      content={
        <div style={{ width: 360, maxHeight: 420, overflowY: 'auto' }}>
          {!q.data?.rows?.length && <Typography.Text type="secondary">No notifications yet.</Typography.Text>}
          {q.data?.rows?.map((n: any) => (
            <div key={n.id} onClick={() => read(n)} style={{ cursor: 'pointer', padding: '8px 6px', borderBottom: '1px solid #f5f5f5', background: n.readAt ? undefined : '#f0f7ff', display: 'flex', gap: 8 }}>
              <span style={{ width: 8, height: 8, borderRadius: 4, marginTop: 6, flex: 'none', background: SEV_COLOR[n.severity] ?? '#1677ff' }} />
              <div style={{ minWidth: 0 }}>
                <div style={{ fontWeight: n.readAt ? 400 : 600, fontSize: 13 }}>{n.title}</div>
                {n.body && <div style={{ fontSize: 12, color: '#595959' }}>{n.body}</div>}
                <div style={{ fontSize: 11, color: '#8c8c8c' }}>{formatDateTime(n.createdAt)}</div>
              </div>
            </div>
          ))}
        </div>
      }
    >
      <Badge count={q.data?.unreadCount ?? 0} size="small" overflowCount={99}>
        <Button type="text" shape="circle" icon={<BellOutlined />} />
      </Badge>
    </Popover>
  );
}

export function PageTitle({ title, extra }: { title?: ReactNode; extra?: ReactNode }) {
  const { me } = useAuth();
  const cur = useCurrentLeaf(me?.menu);
  return (
    <div style={{ marginBottom: 12 }}>
      <Breadcrumb
        items={[
          { title: <Link to="/dashboard">Home</Link> },
          ...(cur && cur.group.key !== 'home' ? [{ title: cur.group.label }] : []),
          { title: title ?? cur?.leaf.label ?? '' },
        ]}
      />
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 8, marginTop: 4 }}>
        <Typography.Title level={4} style={{ margin: 0 }}>
          {title ?? cur?.leaf.label}
        </Typography.Title>
        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>{extra}</div>
      </div>
    </div>
  );
}

export default function AppShell() {
  const { me, logout } = useAuth();
  const screens = Grid.useBreakpoint();
  const mobile = !screens.lg;
  const [collapsed, setCollapsed] = useState(false);
  const [drawer, setDrawer] = useState(false);
  const navigate = useNavigate();
  const cur = useCurrentLeaf(me?.menu);

  return (
    <Layout style={{ minHeight: '100vh' }}>
      {!mobile && (
        <Sider width={248} collapsedWidth={72} collapsed={collapsed} trigger={null} style={{ position: 'sticky', top: 0, height: '100vh' }}>
          <SideMenu collapsed={collapsed} />
        </Sider>
      )}
      {mobile && (
        <Drawer open={drawer} onClose={() => setDrawer(false)} placement="left" width={270} styles={{ body: { padding: 0, background: '#0b1f3a' } }} closable={false}>
          <SideMenu onNavigate={() => setDrawer(false)} />
        </Drawer>
      )}
      <Layout>
        <Header style={{ display: 'flex', alignItems: 'center', gap: 12, position: 'sticky', top: 0, zIndex: 20, borderBottom: '1px solid #eef0f3' }}>
          <Button
            type="text"
            icon={mobile ? <MenuOutlined /> : collapsed ? <MenuUnfoldOutlined /> : <MenuFoldOutlined />}
            onClick={() => (mobile ? setDrawer(true) : setCollapsed(!collapsed))}
          />
          <Typography.Text strong style={{ fontSize: 16, flex: 1, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
            {cur?.leaf.label ?? 'Tharai Fleet'}
          </Typography.Text>
          {!mobile && <StatusPill />}
          <NotificationBell />
          <Dropdown
            trigger={['click']}
            menu={{
              items: [
                { key: 'who', label: <div><b>{me?.user.name}</b><div style={{ fontSize: 12, color: '#8c8c8c' }}>{me?.user.email} · {me?.user.role}</div></div>, disabled: true },
                { type: 'divider' },
                ...(me?.user.supervisorId ? [{ key: 'm', icon: <MobileOutlined />, label: 'Supervisor mobile view' }] : []),
                { key: 'logout', icon: <LogoutOutlined />, label: 'Log out', danger: true },
              ],
              onClick: ({ key }) => (key === 'logout' ? logout() : key === 'm' ? navigate('/m') : undefined),
            }}
          >
            <Button type="text" icon={<Avatar size="small" icon={<UserOutlined />} style={{ background: '#1677ff' }} />}>
              {!mobile && me?.user.name}
            </Button>
          </Dropdown>
        </Header>
        <Content style={{ padding: mobile ? 12 : 20, minWidth: 0 }}>
          <Outlet />
        </Content>
      </Layout>
    </Layout>
  );
}
