import { CarOutlined, DashboardOutlined, EnvironmentOutlined, LockOutlined, MailOutlined, SafetyCertificateOutlined, ToolOutlined, WalletOutlined, WarningOutlined } from '@ant-design/icons';
import { Alert, Button, Form, Input } from 'antd';
import { useState } from 'react';
import { errMsg } from '../api/client';
import { useAuth } from '../auth/AuthContext';
import { BrandLogo } from '../components/Brand';

/** Winding route the bus follows (same path drawn as the road) */
const ROUTE = 'M -20 300 C 80 300, 110 190, 210 200 S 330 330, 430 270 S 560 120, 660 170';
const STOPS: [number, number][] = [[110, 262], [258, 228], [430, 270], [600, 150]];

const CSS = `
.tf-login { min-height: 100vh; display: flex; background: #f4f7fb; }
.tf-hero { position: relative; flex: 1.15; overflow: hidden; color: #fff; display: flex; flex-direction: column; justify-content: space-between; padding: 40px 48px;
  background: radial-gradient(120% 90% at 0% 0%, #1d4ed8 0%, #0b1f3a 55%, #061225 100%); }
.tf-hero::after { content: ''; position: absolute; inset: 0; pointer-events: none;
  background-image: radial-gradient(rgba(255,255,255,.07) 1px, transparent 1px); background-size: 22px 22px; }
.tf-hero > * { position: relative; z-index: 1; }
.tf-brand { display: flex; align-items: center; gap: 14px; flex-wrap: wrap; }
.tf-product { border-left: 1px solid rgba(255,255,255,.25); padding-left: 14px; line-height: 1.2; }
.tf-brand b { font-size: 20px; letter-spacing: .2px; }
.tf-brand small { display: block; opacity: .7; font-size: 12px; }
.tf-head { font-size: clamp(28px, 3.2vw, 42px); line-height: 1.15; font-weight: 700; margin: 0 0 12px; max-width: 560px; }
.tf-head span { background: linear-gradient(90deg, #fbbf24, #f97316); -webkit-background-clip: text; background-clip: text; color: transparent; }
.tf-sub { opacity: .78; font-size: 15px; max-width: 480px; margin: 0; }
.tf-scene { width: 100%; max-width: 640px; height: auto; margin: 8px 0; }
.tf-chips { display: flex; flex-wrap: wrap; gap: 8px; }
.tf-chip { display: inline-flex; align-items: center; gap: 6px; padding: 6px 12px; border-radius: 999px; font-size: 13px;
  background: rgba(255,255,255,.08); border: 1px solid rgba(255,255,255,.14); backdrop-filter: blur(4px); }
.tf-foot { font-size: 12px; opacity: .55; }
.tf-pulse { animation: tfPulse 2.4s ease-out infinite; transform-origin: center; transform-box: fill-box; }
@keyframes tfPulse { 0% { opacity: .7; transform: scale(.6); } 100% { opacity: 0; transform: scale(2.4); } }
.tf-dash { stroke-dasharray: 10 12; animation: tfDash 1.6s linear infinite; }
@keyframes tfDash { to { stroke-dashoffset: -22; } }

.tf-panel { flex: 1; display: flex; align-items: center; justify-content: center; padding: 32px 20px; }
.tf-card { width: 400px; max-width: 100%; }
.tf-card h1 { font-size: 28px; margin: 0; color: #0b1f3a; }
.tf-card .tf-hello { color: #f97316; font-weight: 600; font-size: 14px; letter-spacing: .3px; }
.tf-card .tf-muted { color: #64748b; margin: 6px 0 24px; }
.tf-card .ant-input-affix-wrapper { border-radius: 10px; padding-block: 9px; }
.tf-btn.ant-btn { height: 46px; border-radius: 10px; font-weight: 600; border: 0;
  background: linear-gradient(90deg, #1d4ed8, #2563eb 60%, #0ea5e9); box-shadow: 0 8px 20px -8px rgba(37,99,235,.7); }
.tf-trust { display: flex; align-items: center; gap: 8px; margin-top: 22px; color: #64748b; font-size: 12px; }
.tf-mobile-hero { display: none; }

@media (max-width: 900px) {
  .tf-login { flex-direction: column; background: #fff; }
  .tf-hero { display: none; }
  .tf-mobile-hero { display: block; color: #fff; padding: 22px 20px 54px; border-radius: 0 0 28px 28px;
    background: radial-gradient(140% 120% at 0% 0%, #1d4ed8 0%, #0b1f3a 70%); }
  .tf-mobile-hero .tf-scene { margin: 6px 0 0; }
  .tf-panel { align-items: flex-start; margin-top: -36px; padding-top: 0; }
  .tf-card { background: #fff; border-radius: 18px; padding: 24px 20px; box-shadow: 0 12px 32px -12px rgba(11,31,58,.35); }
}
@media (prefers-reduced-motion: reduce) { .tf-pulse, .tf-dash { animation: none; } .tf-bus { display: none; } }
`;

function RouteScene({ compact }: { compact?: boolean }) {
  const gid = compact ? 'tfRoadM' : 'tfRoadD';
  return (
    <svg className="tf-scene" viewBox={compact ? '0 110 640 230' : '0 60 640 320'} role="img" aria-label="Bus moving along its route">
      <defs>
        <linearGradient id={gid} x1="0" x2="1">
          <stop offset="0" stopColor="#38bdf8" stopOpacity=".15" />
          <stop offset=".5" stopColor="#38bdf8" stopOpacity=".55" />
          <stop offset="1" stopColor="#fbbf24" stopOpacity=".5" />
        </linearGradient>
      </defs>
      {/* skyline: depot, college, IT park */}
      <g fill="rgba(255,255,255,.07)">
        <rect x="40" y="150" width="46" height="70" rx="3" />
        <rect x="92" y="125" width="30" height="95" rx="3" />
        <rect x="300" y="110" width="58" height="90" rx="3" />
        <path d="M296 112 l33 -22 l33 22 z" />
        <rect x="500" y="70" width="40" height="110" rx="3" />
        <rect x="546" y="95" width="56" height="85" rx="3" />
      </g>
      {/* road */}
      <path d={ROUTE} fill="none" stroke={`url(#${gid})`} strokeWidth="26" strokeLinecap="round" />
      <path d={ROUTE} fill="none" stroke="rgba(255,255,255,.55)" strokeWidth="2" className="tf-dash" />
      {/* stops */}
      {STOPS.map(([x, y], i) => (
        <g key={i}>
          <circle cx={x} cy={y} r="9" fill={i === STOPS.length - 1 ? '#fbbf24' : '#38bdf8'} className="tf-pulse" />
          <circle cx={x} cy={y} r="6" fill="#fff" />
          <circle cx={x} cy={y} r="3" fill={i === STOPS.length - 1 ? '#f97316' : '#1d4ed8'} />
        </g>
      ))}
      {/* the bus */}
      <g className="tf-bus">
        <g transform="translate(-22 -15)">
          <rect x="0" y="0" width="44" height="22" rx="6" fill="#fbbf24" />
          <rect x="4" y="4" width="8" height="7" rx="1.5" fill="#0b1f3a" />
          <rect x="14" y="4" width="8" height="7" rx="1.5" fill="#0b1f3a" />
          <rect x="24" y="4" width="8" height="7" rx="1.5" fill="#0b1f3a" />
          <rect x="34" y="4" width="7" height="9" rx="1.5" fill="#bae6fd" />
          <rect x="0" y="14" width="44" height="3" fill="#f97316" />
          <circle cx="10" cy="22" r="4" fill="#0b1f3a" stroke="#fff" strokeWidth="1.5" />
          <circle cx="34" cy="22" r="4" fill="#0b1f3a" stroke="#fff" strokeWidth="1.5" />
        </g>
        <animateMotion dur="11s" repeatCount="indefinite" rotate="auto" path={ROUTE} />
      </g>
    </svg>
  );
}

function greeting() {
  const h = Number(new Intl.DateTimeFormat('en-IN', { hour: 'numeric', hour12: false, timeZone: 'Asia/Kolkata' }).format(new Date()));
  return h < 12 ? 'Good morning' : h < 17 ? 'Good afternoon' : 'Good evening';
}

const FEATURES = [
  { icon: <EnvironmentOutlined />, label: 'Live GPS tracking' },
  { icon: <CarOutlined />, label: 'Trips & attendance' },
  { icon: <DashboardOutlined />, label: 'Fuel & mileage' },
  { icon: <ToolOutlined />, label: 'Tyres & maintenance' },
  { icon: <WalletOutlined />, label: 'Payroll & budget' },
];

export default function LoginPage() {
  const { login } = useAuth();
  const [error, setError] = useState<string>();
  const [busy, setBusy] = useState(false);
  const [caps, setCaps] = useState(false);

  return (
    <div className="tf-login">
      <style>{CSS}</style>

      {/* desktop: story panel */}
      <section className="tf-hero">
        <div className="tf-brand">
          <BrandLogo height={42} />
          <div className="tf-product">
            <b>Fleet</b>
            <small>Fleet management · Coimbatore</small>
          </div>
        </div>
        <div>
          <h2 className="tf-head">
            Every bus, every route,<br />
            <span>one control room.</span>
          </h2>
          <p className="tf-sub">Staff and college transport across Tamil Nadu. Trips, drivers, fuel, tyres and money in one place, on desktop and phone.</p>
          <RouteScene />
          <div className="tf-chips">
            {FEATURES.map((f) => (
              <span key={f.label} className="tf-chip">{f.icon}{f.label}</span>
            ))}
          </div>
        </div>
        <div className="tf-foot">© {new Date().getFullYear()} Tharai Travelss. All rights reserved.</div>
      </section>

      {/* phone: compact banner */}
      <div className="tf-mobile-hero">
        <div className="tf-brand">
          <BrandLogo height={24} />
          <div className="tf-product">
            <b>Fleet</b>
          </div>
        </div>
        <RouteScene compact />
      </div>

      <section className="tf-panel">
        <div className="tf-card">
          <div className="tf-hello">வணக்கம் · {greeting()}</div>
          <h1>Sign in to your account</h1>
          <p className="tf-muted">Use the email and password your administrator gave you.</p>
          {error && <Alert type="error" showIcon message={error} style={{ marginBottom: 16, borderRadius: 10 }} />}
          <Form
            layout="vertical"
            requiredMark={false}
            onFinish={async (v) => {
              setBusy(true);
              setError(undefined);
              try {
                await login(v.email, v.password);
              } catch (e) {
                setError(errMsg(e));
              } finally {
                setBusy(false);
              }
            }}
          >
            <Form.Item name="email" label="Email" rules={[{ required: true, type: 'email', message: 'Enter your email' }]}>
              <Input prefix={<MailOutlined style={{ color: '#94a3b8' }} />} placeholder="you@tharai.in" autoComplete="username" size="large" autoFocus />
            </Form.Item>
            <Form.Item
              name="password"
              label="Password"
              rules={[{ required: true, message: 'Enter your password' }]}
              extra={caps ? <span style={{ color: '#d97706' }}><WarningOutlined /> Caps Lock is on</span> : undefined}
            >
              <Input.Password
                prefix={<LockOutlined style={{ color: '#94a3b8' }} />}
                placeholder="••••••••"
                autoComplete="current-password"
                size="large"
                onKeyUp={(e) => setCaps(e.getModifierState?.('CapsLock') ?? false)}
              />
            </Form.Item>
            <Button className="tf-btn" type="primary" htmlType="submit" block size="large" loading={busy}>
              {busy ? 'Signing in…' : 'Sign in'}
            </Button>
          </Form>
          <div className="tf-trust">
            <SafetyCertificateOutlined /> Secure sign-in · Forgot your password? Ask your administrator to reset it.
          </div>
        </div>
      </section>
    </div>
  );
}
