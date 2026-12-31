import { useEffect, useRef, useState } from "react";
import * as THREE from "three";

type Peer = { id: string; x: number; z: number };
const SERVER_URL = import.meta.env.VITE_SERVER_URL ?? (window.location.protocol === "https:" ? `wss://${window.location.host}` : "ws://localhost:2567");

export default function App() {
  const host = useRef<HTMLDivElement>(null);
  const [status, setStatus] = useState("Conectando ao servidor…");
  const [players, setPlayers] = useState(1);
  const mobileMove = useRef({ x: 0, z: 0 });

  useEffect(() => {
    if (!host.current) return;
    const scene = new THREE.Scene();
    scene.background = new THREE.Color("#9bc9e8");
    scene.fog = new THREE.Fog("#9bc9e8", 18, 55);
    const camera = new THREE.PerspectiveCamera(65, 1, 0.1, 100);
    const renderer = new THREE.WebGLRenderer({ antialias: true });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    renderer.shadowMap.enabled = true;
    host.current.appendChild(renderer.domElement);

    scene.add(new THREE.HemisphereLight(0xffffff, 0x667788, 2));
    const sun = new THREE.DirectionalLight(0xffffff, 2.2);
    sun.position.set(-5, 12, 7);
    sun.castShadow = true;
    scene.add(sun);

    const floor = new THREE.Mesh(
      new THREE.BoxGeometry(50, 0.5, 50),
      new THREE.MeshStandardMaterial({ color: "#62a85b" })
    );
    floor.position.y = -0.3;
    floor.receiveShadow = true;
    scene.add(floor);

    const grid = new THREE.GridHelper(50, 50, 0x477d45, 0x75b66c);
    grid.position.y = -0.03;
    scene.add(grid);

    for (let i = 0; i < 18; i++) {
      const h = 1 + (i % 4) * 0.55;
      const block = new THREE.Mesh(
        new THREE.BoxGeometry(1.5, h, 1.5),
        new THREE.MeshStandardMaterial({ color: i % 2 ? "#e6a34b" : "#d9e3ed" })
      );
      block.position.set(Math.sin(i * 8) * 9, h / 2, Math.cos(i * 5) * 9);
      block.castShadow = true;
      block.receiveShadow = true;
      scene.add(block);
    }

    const avatar = new THREE.Group();
    const body = new THREE.Mesh(
      new THREE.BoxGeometry(0.8, 1.1, 0.45),
      new THREE.MeshStandardMaterial({ color: "#3267d5" })
    );
    body.position.y = 1.05;
    body.castShadow = true;
    avatar.add(body);
    const head = new THREE.Mesh(
      new THREE.SphereGeometry(0.34, 20, 16),
      new THREE.MeshStandardMaterial({ color: "#f1c49b" })
    );
    head.position.y = 1.85;
    head.castShadow = true;
    avatar.add(head);
    scene.add(avatar);

    const peerMeshes = new Map<string, THREE.Mesh>();
    const keys = new Set<string>();
    let server: WebSocket | undefined;
    let lastSend = 0;
    let x = 0, z = 0, yaw = 0;
    const onKeyDown = (e: KeyboardEvent) => keys.add(e.key.toLowerCase());
    const onKeyUp = (e: KeyboardEvent) => keys.delete(e.key.toLowerCase());
    window.addEventListener("keydown", onKeyDown);
    window.addEventListener("keyup", onKeyUp);

    try {
      server = new WebSocket(SERVER_URL);
      server.onopen = () => setStatus("Online · mundo de teste");
      server.onclose = () => setStatus("Offline · servidor indisponível");
      server.onerror = () => setStatus("Não foi possível conectar");
      server.onmessage = (event) => {
        const msg = JSON.parse(event.data as string);
        if (msg.type === "state") {
          const others = (msg.players as Peer[]).filter(p => p.id !== msg.selfId);
          setPlayers(others.length + 1);
          const alive = new Set(others.map(p => p.id));
          for (const [id, mesh] of peerMeshes) {
            if (!alive.has(id)) { scene.remove(mesh); peerMeshes.delete(id); }
          }
          for (const peer of others) {
            let mesh = peerMeshes.get(peer.id);
            if (!mesh) {
              mesh = new THREE.Mesh(
                new THREE.BoxGeometry(0.8, 1.5, 0.6),
                new THREE.MeshStandardMaterial({ color: "#e45a75" })
              );
              mesh.position.y = 0.75;
              scene.add(mesh);
              peerMeshes.set(peer.id, mesh);
            }
            mesh.position.x = peer.x;
            mesh.position.z = peer.z;
          }
        }
      };
    } catch { setStatus("Falha ao iniciar conexão"); }

    const resize = () => {
      const w = host.current?.clientWidth ?? window.innerWidth;
      const h = host.current?.clientHeight ?? window.innerHeight;
      camera.aspect = w / Math.max(h, 1);
      camera.updateProjectionMatrix();
      renderer.setSize(w, h);
    };
    const observer = new ResizeObserver(resize);
    observer.observe(host.current);
    resize();

    let frame = 0;
    const tick = (time: number) => {
      frame = requestAnimationFrame(tick);
      const forward = (keys.has("w") || keys.has("arrowup") ? 1 : 0) -
        (keys.has("s") || keys.has("arrowdown") ? 1 : 0) + mobileMove.current.z;
      const side = (keys.has("d") || keys.has("arrowright") ? 1 : 0) -
        (keys.has("a") || keys.has("arrowleft") ? 1 : 0) + mobileMove.current.x;
      const len = Math.hypot(side, forward) || 1;
      const speed = 0.095;
      x += side / len * speed;
      z -= forward / len * speed;
      x = THREE.MathUtils.clamp(x, -23, 23);
      z = THREE.MathUtils.clamp(z, -23, 23);
      if (Math.abs(side) + Math.abs(forward) > 0.01) yaw = Math.atan2(side, forward);
      avatar.position.set(x, 0, z);
      avatar.rotation.y = yaw;
      camera.position.lerp(new THREE.Vector3(x + Math.sin(yaw) * 5, 4.2, z + Math.cos(yaw) * 5), 0.08);
      camera.lookAt(x, 1.1, z);
      if (server?.readyState === WebSocket.OPEN && time - lastSend > 50) {
        server.send(JSON.stringify({ type: "move", x, z }));
        lastSend = time;
      }
      renderer.render(scene, camera);
    };
    tick(0);

    return () => {
      cancelAnimationFrame(frame);
      observer.disconnect();
      window.removeEventListener("keydown", onKeyDown);
      window.removeEventListener("keyup", onKeyUp);
      server?.close();
      renderer.dispose();
      host.current?.removeChild(renderer.domElement);
      scene.traverse(obj => {
        if (obj instanceof THREE.Mesh) {
          obj.geometry.dispose();
          const materials = Array.isArray(obj.material) ? obj.material : [obj.material];
          materials.forEach(m => m.dispose());
        }
      });
    };
  }, []);

  const hold = (x: number, z: number) => { mobileMove.current = { x, z }; };
  return <main className="app">
    <div className="game" ref={host} />
    <header className="hud">
      <div className="brand"><span className="brand-mark">R</span><div><strong>RoLox</strong><small>PLAYGROUND</small></div></div>
      <div className="connection"><i />{status}</div>
      <div className="count">♟ {players} jogador{players === 1 ? "" : "es"}</div>
    </header>
    <section className="welcome"><strong>Seu primeiro mundo começa aqui.</strong><span>Explore, construa e jogue com outras pessoas.</span></section>
    <div className="controls-hint">W A S D ou setas para mover · câmera acompanha seu personagem</div>
    <div className="mobile-pad" aria-label="Controles móveis">
      <button onPointerDown={() => hold(0, 1)} onPointerUp={() => hold(0, 0)} onPointerLeave={() => hold(0, 0)}>▲</button>
      <div><button onPointerDown={() => hold(-1, 0)} onPointerUp={() => hold(0, 0)} onPointerLeave={() => hold(0, 0)}>◀</button><button onPointerDown={() => hold(1, 0)} onPointerUp={() => hold(0, 0)} onPointerLeave={() => hold(0, 0)}>▶</button></div>
      <button onPointerDown={() => hold(0, -1)} onPointerUp={() => hold(0, 0)} onPointerLeave={() => hold(0, 0)}>▼</button>
    </div>
  </main>;
}
