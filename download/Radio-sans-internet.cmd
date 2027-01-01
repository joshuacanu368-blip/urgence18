<# : URGENCE 18 - Radio sans Internet (double-cliquez sur ce fichier)
@echo off
title URGENCE 18 - Radio sans Internet
powershell -NoProfile -ExecutionPolicy Bypass -Command "iex ([IO.File]::ReadAllText('%~f0', [Text.Encoding]::UTF8))"
echo.
pause
goto :EOF
#>
# ---------------------------------------------------------------------------------------------------------------
# URGENCE 18 — « Radio sans Internet » : petit relais à laisser ouvert sur l'ordinateur pendant la partie.
# Le jeu (sur cet ordinateur) et la radio (appli Android, sur le même Wi-Fi) s'y connectent et s'échangent leurs
# messages, exactement comme ils le font par Internet. Rien n'est installé, rien n'est envoyé ailleurs.
# Pour l'arrêter : fermez cette fenêtre.
# ---------------------------------------------------------------------------------------------------------------
$ErrorActionPreference = 'Stop'
$port = 47180
$cs = @'
using System;
using System.Collections.Generic;
using System.IO;
using System.Net;
using System.Net.NetworkInformation;
using System.Net.Sockets;
using System.Security.Cryptography;
using System.Text;
using System.Text.RegularExpressions;
using System.Threading;

public class U18Relais {
    class Client { public NetworkStream ns; public string topic, nom; public readonly object w = new object(); }
    static readonly List<Client> clients = new List<Client>();
    static readonly object g = new object();

    public static string[] Adresses() {
        var avec = new List<string>(); var sans = new List<string>();
        foreach (var ni in NetworkInterface.GetAllNetworkInterfaces()) {
            if (ni.OperationalStatus != OperationalStatus.Up || ni.NetworkInterfaceType == NetworkInterfaceType.Loopback || ni.NetworkInterfaceType == NetworkInterfaceType.Tunnel) continue;
            var p = ni.GetIPProperties(); bool passerelle = false;
            foreach (var gw in p.GatewayAddresses) if (gw.Address.AddressFamily == AddressFamily.InterNetwork && !gw.Address.Equals(IPAddress.Any)) passerelle = true;
            string d = (ni.Description + " " + ni.Name).ToLower();
            bool virtuel = d.Contains("virtual") || d.Contains("vethernet") || d.Contains("vmware") || d.Contains("virtualbox") || d.Contains("hyper-v") || d.Contains("wsl");
            foreach (var a in p.UnicastAddresses) {
                if (a.Address.AddressFamily != AddressFamily.InterNetwork) continue;
                string ip = a.Address.ToString(); if (ip.StartsWith("169.254.") || ip.StartsWith("127.")) continue;
                if (passerelle && !virtuel) avec.Add(ip); else sans.Add(ip);
            }
        }
        // Wi-Fi/box d'abord (192.168…), puis le partage de connexion d'un téléphone (souvent 192.168.43… ou 172.20…)
        Comparison<string> tri = (x, y) => Rang(x).CompareTo(Rang(y));
        avec.Sort(tri); sans.Sort(tri); avec.AddRange(sans); return avec.ToArray();
    }
    static int Rang(string ip) { return ip.StartsWith("192.168.") ? 0 : ip.StartsWith("10.") ? 1 : ip.StartsWith("172.") ? 2 : 3; }

    public static void Lancer(int port) {
        var l = new TcpListener(IPAddress.Any, port);
        l.Start();
        while (true) {
            var t = l.AcceptTcpClient();
            var th = new Thread(() => Servir(t)); th.IsBackground = true; th.Start();
        }
    }

    static void Log(string s) { Console.WriteLine(DateTime.Now.ToString("HH:mm:ss") + "  " + s); }

    static string LireEntete(NetworkStream ns) {
        var b = new List<byte>(); int n = 0;
        while (b.Count < 16384) {
            int x = ns.ReadByte(); if (x < 0) return null;
            b.Add((byte)x);
            n = (x == '\n' && b.Count >= 4 && b[b.Count - 2] == '\r' && b[b.Count - 3] == '\n') ? 1 : 0;
            if (n == 1) return Encoding.ASCII.GetString(b.ToArray());
        }
        return null;
    }
    static byte[] Lire(NetworkStream ns, long n) {
        var b = new byte[n]; long o = 0;
        while (o < n) { int r = ns.Read(b, (int)o, (int)Math.Min(65536, n - o)); if (r <= 0) throw new IOException("fin"); o += r; }
        return b;
    }
    static void Ecrire(NetworkStream ns, string s) { var b = Encoding.ASCII.GetBytes(s); ns.Write(b, 0, b.Length); }

    static void Servir(TcpClient t) {
        t.NoDelay = true; var ns = t.GetStream(); Client c = null;
        try {
            string h = LireEntete(ns); if (h == null) return;
            if (h.StartsWith("OPTIONS")) {
                Ecrire(ns, "HTTP/1.1 204 No Content\r\nAccess-Control-Allow-Origin: *\r\nAccess-Control-Allow-Methods: GET\r\nAccess-Control-Allow-Headers: *\r\nAccess-Control-Allow-Private-Network: true\r\nContent-Length: 0\r\nConnection: close\r\n\r\n");
                return;
            }
            var key = Regex.Match(h, @"Sec-WebSocket-Key:\s*(\S+)", RegexOptions.IgnoreCase);
            if (!key.Success) { // le jeu demande l'adresse de l'ordinateur sur le Wi-Fi
                var l = new List<string>(); foreach (var ip in Adresses()) l.Add("\"" + ip + "\"");
                var b = Encoding.UTF8.GetBytes("{\"app\":\"urgence18-relais\",\"ips\":[" + string.Join(",", l.ToArray()) + "]}");
                Ecrire(ns, "HTTP/1.1 200 OK\r\nContent-Type: application/json\r\nAccess-Control-Allow-Origin: *\r\nAccess-Control-Allow-Private-Network: true\r\nCache-Control: no-store\r\nContent-Length: " + b.Length + "\r\nConnection: close\r\n\r\n");
                ns.Write(b, 0, b.Length);
                return;
            }
            string acc = Convert.ToBase64String(SHA1.Create().ComputeHash(Encoding.ASCII.GetBytes(key.Groups[1].Value + "258EAFA5-E914-47DA-95CA-C5AB0DC85B11")));
            Ecrire(ns, "HTTP/1.1 101 Switching Protocols\r\nUpgrade: websocket\r\nConnection: Upgrade\r\nSec-WebSocket-Accept: " + acc + "\r\n\r\n");
            var ep = (IPEndPoint)t.Client.RemoteEndPoint;
            c = new Client { ns = ns, nom = IPAddress.IsLoopback(ep.Address) ? "le jeu (cet ordinateur)" : "une radio (" + ep.Address + ")" };
            lock (g) clients.Add(c);
            var msg = new MemoryStream();
            while (true) {
                int b0 = ns.ReadByte(), b1 = ns.ReadByte(); if (b0 < 0 || b1 < 0) break;
                int op = b0 & 15; bool fin = (b0 & 128) != 0; long len = b1 & 127;
                if (len == 126) { var e = Lire(ns, 2); len = (e[0] << 8) | e[1]; }
                else if (len == 127) { var e = Lire(ns, 8); len = 0; for (int i = 0; i < 8; i++) len = (len << 8) | e[i]; }
                if (len > 16 * 1024 * 1024) break;
                byte[] m = (b1 & 128) != 0 ? Lire(ns, 4) : null;
                byte[] d = Lire(ns, len);
                if (m != null) for (int i = 0; i < d.Length; i++) d[i] ^= m[i % 4];
                if (op == 8) { Envoyer(c, 8, new byte[0]); break; }
                if (op == 9) { Envoyer(c, 10, d); continue; }
                if (op == 10) continue;
                msg.Write(d, 0, d.Length);
                if (!fin) continue;
                string txt = Encoding.UTF8.GetString(msg.ToArray()); msg.SetLength(0);
                Recu(c, txt);
            }
        } catch (Exception) { }
        finally {
            if (c != null) { lock (g) clients.Remove(c); if (c.topic != null) Log("Déconnecté : " + c.nom); }
            try { t.Close(); } catch (Exception) { }
        }
    }

    // Même langage que le service gratuit utilisé par Internet (Supabase) : rejoindre un salon, diffuser aux autres
    static void Recu(Client c, string t) {
        var m = Regex.Match(t, "^\\{\"topic\":\"([^\"]*)\",\"event\":\"([^\"]*)\"");
        if (!m.Success) return;
        string topic = m.Groups[1].Value, ev = m.Groups[2].Value;
        var r = Regex.Match(t, "\"ref\":\"(\\d+)\"(,\"join_ref\":\"\\d*\")?\\}$");
        string re = r.Success ? r.Groups[1].Value : "0";
        if (ev == "heartbeat") { Texte(c, "{\"topic\":\"phoenix\",\"event\":\"phx_reply\",\"payload\":{\"status\":\"ok\",\"response\":{}},\"ref\":\"" + re + "\"}"); return; }
        if (ev == "phx_join") {
            c.topic = topic;
            Texte(c, "{\"topic\":\"" + topic + "\",\"event\":\"phx_reply\",\"payload\":{\"status\":\"ok\",\"response\":{}},\"ref\":\"" + re + "\"}");
            Log("Connecté : " + c.nom);
            return;
        }
        if (ev == "broadcast" && topic == c.topic) {
            Client[] l; lock (g) l = clients.ToArray();
            foreach (var o in l) if (o != c && o.topic == topic) Texte(o, t);
        }
    }
    static void Texte(Client c, string s) { Envoyer(c, 1, Encoding.UTF8.GetBytes(s)); }
    static void Envoyer(Client c, int op, byte[] d) {
        try {
            var h = new MemoryStream(); h.WriteByte((byte)(0x80 | op));
            if (d.Length < 126) h.WriteByte((byte)d.Length);
            else if (d.Length < 65536) { h.WriteByte(126); h.WriteByte((byte)(d.Length >> 8)); h.WriteByte((byte)d.Length); }
            else { h.WriteByte(127); for (int i = 7; i >= 0; i--) h.WriteByte((byte)((long)d.Length >> (8 * i))); }
            lock (c.w) { var hb = h.ToArray(); c.ns.Write(hb, 0, hb.Length); c.ns.Write(d, 0, d.Length); }
        } catch (Exception) { }
    }
}
'@
try { Add-Type -TypeDefinition $cs -Language CSharp } catch { Write-Host "Impossible de démarrer : $($_.Exception.Message)" -ForegroundColor Red; return }
$ips = [U18Relais]::Adresses()
Write-Host ''
Write-Host '  URGENCE 18 — Radio sans Internet' -ForegroundColor Yellow
Write-Host '  ---------------------------------'
try {
    $test = [System.Net.Sockets.TcpListener]::new([System.Net.IPAddress]::Any, $port); $test.Start(); $test.Stop()
} catch {
    Write-Host "  Le programme est déjà ouvert (port $port occupé). Vous pouvez fermer cette fenêtre." -ForegroundColor Red
    return
}
if ($ips.Count) { Write-Host "  Prêt. Adresse de cet ordinateur sur le Wi-Fi : $($ips[0])" -ForegroundColor Green; if ($ips.Count -gt 1) { Write-Host "  (autres adresses : $(($ips | Select-Object -Skip 1) -join ', '))" } }
else { Write-Host '  Prêt, mais cet ordinateur n''est relié à aucun Wi-Fi ni réseau : connectez-le au même Wi-Fi que le téléphone.' -ForegroundColor Red }
Write-Host ''
Write-Host '  1. Dans le jeu : panneau Radio > « 📻 Téléphone » > « 📶 Wi-Fi sans Internet ».'
Write-Host '  2. Sur le téléphone (même Wi-Fi) : scannez le QR code avec l''appli URGENCE 18 Radio.'
Write-Host '  Si Windows demande l''autorisation du pare-feu : cochez « Réseaux privés » puis « Autoriser ».'
Write-Host '  Laissez cette fenêtre ouverte pendant la partie. Pour arrêter : fermez-la.'
Write-Host ''
[U18Relais]::Lancer($port)
