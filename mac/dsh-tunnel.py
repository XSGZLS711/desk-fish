#!/usr/bin/env python3
"""
dsh-tunnel: 在 Mac 本机回环地址上开一个端口，把流量原样转发到 Windows 上的 DSH。

为什么要这一层：DSH 网页的登录 cookie 绑定在浏览器看到的 Host 上，而且它的信任栅栏
默认只放行回环地址。经过这个转发，Mac 浏览器访问 http://127.0.0.1:<端口>，
Windows 那边的 DSH 看到的 Host 也是 127.0.0.1:<端口>，和它自己本机访问完全一样。

用法：
  dsh-tunnel.py                      # 用默认值
  dsh-tunnel.py --remote 100.79.219.19:57544 --local 57544
"""
import argparse
import asyncio
import sys

DEFAULT_REMOTE = "100.79.219.19:57544"   # lushan-laptop 的 Tailscale 地址 + DSH 端口
DEFAULT_LOCAL = 57544                    # Mac 本机监听端口，和远端保持一致最省事


async def pump(reader: asyncio.StreamReader, writer: asyncio.StreamWriter) -> None:
    try:
        while True:
            data = await reader.read(65536)
            if not data:
                break
            writer.write(data)
            await writer.drain()
    except (ConnectionResetError, BrokenPipeError, asyncio.CancelledError):
        pass
    finally:
        try:
            writer.close()
        except Exception:
            pass


async def handle(local_reader, local_writer, remote_host, remote_port):
    try:
        remote_reader, remote_writer = await asyncio.wait_for(
            asyncio.open_connection(remote_host, remote_port), timeout=10
        )
    except Exception as e:
        print(f"[dsh-tunnel] 连不上 {remote_host}:{remote_port}: {e}", file=sys.stderr, flush=True)
        local_writer.close()
        return
    await asyncio.gather(
        pump(local_reader, remote_writer),
        pump(remote_reader, local_writer),
    )


async def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("--remote", default=DEFAULT_REMOTE, help="host:port，Windows 上 DSH 的 Tailscale 地址和端口")
    ap.add_argument("--local", type=int, default=DEFAULT_LOCAL, help="Mac 本机监听端口")
    args = ap.parse_args()
    host, _, port = args.remote.rpartition(":")
    port = int(port)

    server = await asyncio.start_server(
        lambda r, w: handle(r, w, host, port), "127.0.0.1", args.local
    )
    print(f"[dsh-tunnel] 127.0.0.1:{args.local} -> {host}:{port}", flush=True)
    async with server:
        await server.serve_forever()


if __name__ == "__main__":
    try:
        asyncio.run(main())
    except KeyboardInterrupt:
        pass
