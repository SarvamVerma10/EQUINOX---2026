import { NextResponse } from 'next/server';
import os from 'os';

export const dynamic = 'force-dynamic';

export async function GET() {
  const interfaces = os.networkInterfaces();
  let lanIp = 'localhost';
  let fallbackIp: string | null = null;

  const isVirtualAdapter = (name: string) =>
    /vethernet|wsl|hyper-v|docker|virtualbox|vmware|bluetooth|loopback|vbox|tap|tun|nord|tailscale/i.test(name);

  // Prefer real physical Wi-Fi / Ethernet non-internal IPv4 addresses
  const orderedNames = Object.keys(interfaces).sort((a, b) => {
    const score = (n: string) => {
      if (/wi-?fi|wlan/i.test(n)) return 0;
      if (/ethernet|eth|en\d/i.test(n) && !isVirtualAdapter(n)) return 1;
      if (!isVirtualAdapter(n)) return 2;
      return 3;
    };
    return score(a) - score(b);
  });

  for (const name of orderedNames) {
    const ifaceList = interfaces[name];
    if (!ifaceList) continue;
    for (const iface of ifaceList) {
      const isIPv4 = iface.family === 'IPv4' || (iface.family as unknown) === 4;
      if (!isIPv4 || iface.internal || iface.address.startsWith('169.254.')) continue;
      if (!isVirtualAdapter(name)) {
        lanIp = iface.address;
        break;
      }
      if (!fallbackIp) fallbackIp = iface.address;
    }
    if (lanIp !== 'localhost') break;
  }

  if (lanIp === 'localhost' && fallbackIp) {
    lanIp = fallbackIp;
  }

  const port = process.env.PORT || '3000';
  const url = lanIp !== 'localhost' ? `http://${lanIp}:${port}` : `http://localhost:${port}`;

  return NextResponse.json({
    ip: lanIp,
    port,
    url
  });
}
