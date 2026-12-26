// Closed fictional universe. No adapters, I/O, real permissions or persistent records.
const designers = ['A', 'B'];
const tick = n => Number.isSafeInteger(n) && n >= 0;
const live = (window, now) => tick(window?.start) && window.start <= now &&
  tick(window.end) && now < window.end && window.revoked === false;
const exact = (obj, names) => obj && typeof obj === 'object' && !Array.isArray(obj) &&
  Object.keys(obj).length === names.length && names.every(k => Object.hasOwn(obj, k));

function authenticated(w, action, actor) {
  const { now, session: s, scope: g, proof: p } = w;
  if (!tick(now) || !live(s, now) || s.subject !== actor || s.verified !== true ||
      s.id !== 'session-' + actor || !live(g, now) || g.subject !== actor ||
      g.action !== action || g.caseId !== w.id || g.handoff !== 'H' + w.id ||
      g.intake !== 'I' + w.id || !tick(w.epoch) || g.epoch !== w.epoch ||
      s.epoch !== w.epoch) return false;
  if (action === 'read') return designers.includes(actor) &&
    w.bindings?.[actor] === w.epoch && g.generation === w.revision;
  return actor === 'F' && w.owner === actor && w.active === true && w.superAdmin === true &&
    live(p, now) && p.subject === actor && p.session === s.id && p.factor === true &&
    p.epoch === w.epoch && p.start >= s.start && g.start <= p.start && p.end - p.start <= 300000;
}

// An observed replacement is an independently supplied fictional fact.
// No command in this model can authorize a replacement.
function consistent(w) {
  if (!['X','Y'].includes(w.id) || w.customer !== (w.id === 'X' ? 'U' : 'V') ||
      w.managed !== true || w.eligible !== true || w.status !== 'open' ||
      !tick(w.revision) || !Array.isArray(w.history) || w.history.length !== w.revision ||
      !Array.isArray(w.reads)) return false;
  let last = 0;
  const keys = new Set();
  for (let i = 0; i < w.revision; i++) {
    const e = w.history[i];
    if (!e || e.id !== w.id || e.before !== i || !tick(e.at) || e.at < last || e.at > w.now ||
        e.actor !== (i < 2 ? 'F' : 'external-fact') ||
        e.action !== (i === 0 ? 'create' : i === 1 ? 'assign' : 'replacement') ||
        (i === 0 ? e.target !== null : !designers.includes(e.target) || !tick(e.binding)) ||
        (i > 1 && e.target === w.history[i-1].target)) return false;
    if (i < 2) {
      if (!tick(e.epoch) || !['one','two','three'].includes(e.key) || keys.has(e.key)) return false;
      keys.add(e.key);
    }
    last = e.at;
  }
  return true;
}

function result(world, outcome, data = null) {
  return { world, outcome, data };
}

export function decide(w, command) {
  const deny = () => result(w, 'denied');
  if (!w || !command || !consistent(w) || w.auditReady !== true) return deny();
  const { action, id } = command;
  const actor = w.session?.subject;
  if (id !== w.id || !['create','assign','read'].includes(action) ||
      !authenticated(w, action, actor)) return deny();
  const event = { id, action, actor, at: w.now, before: w.revision };
  if (action === 'read') {
    const last = w.history.at(-1);
    if (!exact(command, ['action','id']) || w.revision < 2 ||
        last.target !== actor || last.binding !== w.epoch ||
        w.scope.start < last.at || !live(w.assignment, w.now) ||
        w.assignment.start !== last.at || w.assignment.generation !== w.revision ||
        w.assignment.subject !== actor || w.assignment.id !== id) return deny();
    return result({ ...w, reads: [...w.reads, event] }, 'allowed', { caseId: id, status: 'assigned' });
  }

  const assigning = action === 'assign';
  const keys = ['action','id','before','key'];
  if (assigning) keys.push('target');
  if (!exact(command, keys) || !['one','two','three'].includes(command.key) ||
      command.before !== (assigning ? 1 : 0) ||
      (assigning && (!designers.includes(command.target) ||
        !tick(w.bindings?.[command.target]) || w.scope.target !== command.target ||
        w.scope.binding !== w.bindings[command.target]))) return deny();

  const prior = w.history.find(e => e.key === command.key);
  const target = assigning ? command.target : null;
  if (prior) {
    if (prior.actor !== actor || prior.action !== action || prior.target !== target ||
        prior.before !== command.before || prior.epoch !== w.epoch ||
        (assigning && prior.binding !== w.bindings[target])) return deny();
    return result(w, 'replay', { caseId: id });
  }
  if (w.revision !== command.before || w.assignment !== null) return deny();
  const change = { ...event, key: command.key, target, epoch: w.epoch,
    binding: assigning ? w.bindings[target] : null };
  // One immutable return value represents commit. A write failure publishes nothing.
  if (w.writeReady !== true) return deny();
  return result({ ...w, revision: w.revision + 1, history: [...w.history, change] },
    'committed', { caseId: id });
}
