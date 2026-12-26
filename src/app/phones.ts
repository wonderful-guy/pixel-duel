import './phones.css';
import { PhonePad, type PhoneScreen } from './phonePad';

const SEATS = [
  { id: 'p1', label: 'P1 Blue', color: '#5ec8ff' },
  { id: 'p2', label: 'P2 Red', color: '#ff6a5e' },
];
const LABELS: Record<PhoneScreen, string[]> = {
  title: ['Choose'], controls: ['Back'], select: ['Select', 'Back'],
  fight: ['Punch', 'Kick', 'Block'], pause: ['', '', '', 'Choose'], end: ['Choose'],
};
const HINTS: Record<PhoneScreen, string> = {
  title: 'Up/down: mode', controls: 'Controls', select: 'Up/down: stage',
  fight: 'Start: pause', pause: 'Start: resume', end: 'Match over',
};

function gamepad(screen: PhoneScreen, seat: number, name: string) {
  const { label, color } = SEATS[seat]!;
  const faces = ['south', 'east', 'west', 'north'];
  return {
    kind: 'gamepad', title: 'Pixel Duel', modes: ['gamepad'], layout: 'compact', move: 'dpad',
    playerLabel: label, playerColor: color, instruments: { lcd: ['Pixel Duel', label + ' / ' + name, HINTS[screen]] },
    start: screen === 'fight' || screen === 'pause',
    buttons: LABELS[screen].map((label, i) => ({ id: 'face.' + faces[i], label })).filter((b) => b.label),
  };
}

interface Phone {
  id: string;
  connected: boolean;
  nameTag: string;
  seat: number;
  pad: PhonePad;
}
type PhoneEvent = { playerId: string; event: string; payload: { target?: string } };
type Players = ReadonlyMap<string, Phone> & { online: boolean; close(): void };

export function initPhones(canvas: HTMLCanvasElement) {
  const card = document.createElement('section');
  card.className = 'card phones';
  card.innerHTML = `
    <div class="card-head"><h2>Phone controls</h2><button class="btn btn-secondary">Connect</button></div>
    <p role="status"></p>
    <div class="invite" hidden>
      <img width="204" height="204" alt="Scan to join Pixel Duel" />
      <p>Scan with your camera. Choose <strong>Join in your browser</strong>, then pick a player.
      <b></b></p>
    </div>
    <ul></ul>`;
  document.querySelector('.col-side')!.prepend(card);
  const button = card.querySelector('button')!;
  const status = card.querySelector('p')!;
  const invite = card.querySelector<HTMLElement>('.invite')!;
  const image = card.querySelector('img')!;
  const code = card.querySelector('b')!;
  const list = card.querySelector('ul')!;
  const prompt = 'Connect to controller.plus to pair phones and relay input over the internet. ' +
    'Its browser controller collects usage counts. No app needed.';
  let screen: PhoneScreen = 'title';
  let cpu = false;
  let players: Players | undefined;
  let attempt: AbortController | undefined;
  let closeRoom: (() => void) | undefined;
  let refresh: (() => void) | undefined;

  function stop(message = prompt): void {
    attempt?.abort();
    attempt = undefined;
    players?.close();
    players = undefined;
    try { closeRoom?.(); } catch { message = 'Room disconnected. Try again.'; }
    closeRoom = refresh = undefined;
    invite.hidden = true;
    image.onerror = null;
    image.removeAttribute('src');
    code.textContent = '';
    list.replaceChildren();
    status.textContent = message;
    button.textContent = message === prompt ? 'Connect' : 'Retry';
  }

  function showPlayer(p: Phone, busy: boolean, removePhone: () => void): void {
    const seat = SEATS[p.seat];
    const row = document.createElement('li');
    row.style.borderColor = seat?.color ?? 'var(--line)';
    const state = !p.connected ? 'reconnecting' : busy ? 'CPU playing' : seat ? 'paired' : 'choose a player';
    row.textContent = [p.nameTag, seat?.label, state].filter(Boolean).join(' · ');
    const remove = document.createElement('button');
    remove.className = 'btn btn-ghost';
    remove.textContent = 'Remove';
    remove.setAttribute('aria-label', 'Remove ' + p.nameTag);
    remove.onclick = () => { removePhone(); canvas.focus({ preventScroll: true }); };
    row.append(remove);
    list.append(row);
  }

  async function connect(): Promise<void> {
    const request = new AbortController();
    attempt = request;
    button.textContent = 'Cancel';
    status.textContent = 'Connecting to controller.plus…';
    try {
      const url = new URL('./sdk/src/relay-host.mjs', location.href);
      const { createRoom, trackPlayers } = await import(/* @vite-ignore */ url.href);
      if (request.signal.aborted) return;
      const room = await createRoom({
        game: { id: 'pixel-duel', name: 'Pixel Duel' }, maxPlayers: 2,
        relay: 'https://controller.plus', peer: false, localControllers: false,
        fetchImpl: (path: string, init: RequestInit) => fetch(path, {
          ...init, signal: AbortSignal.any([request.signal, init.signal!]),
        }),
      });
      if (request.signal.aborted) return room.close();
      const listeners: (() => void)[] = [];
      closeRoom = () => {
        for (const off of listeners) off();
        room.close();
      };
      button.textContent = 'Disconnect';
      let count = 0;
      const roster: Players = trackPlayers(room, {
        create: () => ({ nameTag: 'Phone ' + ++count, seat: -1, pad: new PhonePad() }),
        changed: () => refresh?.(),
      });
      players = roster;
      const available = (seat: number) => !(cpu && seat === 1) && ![...roster.values()].some((p) => p.seat === seat);
      refresh = () => {
        const help = 'Keyboard stays active. Remove a phone to free its place.';
        status.textContent = !roster.online ? 'Connection lost. Reconnecting…' : roster.size ? help : 'Waiting for a phone…';
        invite.hidden = !roster.online || roster.size >= 2;
        list.replaceChildren();
        for (const p of roster.values()) {
          const seat = SEATS[p.seat];
          const waiting = cpu && p.seat === 1;
          const busy = waiting || (!seat && cpu && !available(0));
          showPlayer(p, busy, () => room.remove(p.id));
          if (!p.connected || !roster.online || waiting) p.pad.reset();
          if (!p.connected || !roster.online) continue;
          if (busy) {
            room.view(p.id, { kind: 'waiting', title: p.nameTag, text: 'CPU playing. Choose 2 Players on the computer.' });
          } else if (!seat) {
            const choices = SEATS.filter((_, i) => available(i));
            const text = screen === 'title' ? 'P1 for solo or either for two' : 'Choose your player';
            room.view(p.id, { kind: 'choices', title: 'Pixel Duel / ' + p.nameTag, text, choices });
          } else room.view(p.id, gamepad(screen, p.seat, p.nameTag));
        }
      };
      listeners.push(room.on('event', ({ playerId, event, payload }: PhoneEvent) => {
        const p = roster.get(playerId);
        if (event === 'controller-leave') return room.remove(playerId);
        if (!p?.connected || !roster.online || p.seat !== -1 || event !== 'choice') return;
        const seat = SEATS.findIndex((s) => s.id === payload?.target);
        if (seat >= 0 && available(seat)) p.seat = seat;
        refresh?.();
      }));
      listeners.push(room.on('input', ({ playerId, input }: { playerId: string; input: { buttons: number[] } }) => {
        const p = roster.get(playerId);
        if (p?.connected && roster.online && p.seat >= 0 && !(cpu && p.seat === 1)) p.pad.push(input.buttons);
      }));
      listeners.push(room.on('error', () => {
        // Established sessions retry transient transport errors on their own.
        if (roster.online || !room.session.reconnect) stop('Room unavailable. Try again for a new code.');
      }));
      listeners.push(room.session.on('disconnected', () => {
        if (!room.session.reconnect) stop('Room closed. Try again for a new code.');
      }));
      const noImage = () => {
        image.hidden = true;
        if (!room.joinCode) stop('No usable invitation. Try again.');
      };
      image.hidden = false;
      image.onerror = noImage;
      if (room.qrSVG) image.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(room.qrSVG);
      else noImage();
      if (room.joinCode) code.textContent = 'Enter code: ' + room.joinCode;
      refresh?.();
    } catch (error) {
      if (request.signal.aborted) return;
      const limited = error instanceof Error && 'code' in error && ['room_limit', 'rate_limited'].includes(String(error.code));
      stop(limited ? 'Too many rooms. Retry in a minute.' : 'Could not connect. Check the SDK and internet connection.');
    }
  }

  status.textContent = prompt;
  button.onclick = (e) => {
    if (attempt) stop();
    else void connect();
    if (e.detail) canvas.focus({ preventScroll: true });
  };
  window.addEventListener('pagehide', () => stop());

  return (next: PhoneScreen, vsCpu: boolean, codes: string[]) => {
    const solo = vsCpu && next !== 'title' && next !== 'controls';
    if (screen !== next || cpu !== solo) {
      screen = next;
      cpu = solo;
      players?.forEach((p) => p.pad.changeScreen());
      refresh?.();
    }
    if (!players?.online) return;
    const bits = [0, 0];
    for (const p of players.values()) {
      if (!p.connected || p.seat < 0 || (cpu && p.seat === 1)) continue;
      const input = p.pad.read(screen, p.seat);
      bits[p.seat] = input.bits;
      // Shared menus take one phone command per tick. Fighter cursors are independent.
      if (input.code && (screen === 'select' || !codes.length)) codes.push(input.code);
    }
    return bits;
  };
}
