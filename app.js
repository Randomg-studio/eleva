// ELEVA by FlexGo Group · app web (catálogo, cursos por bloques, exámenes, compras y panel del dueño)
import { createClient } from 'https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2.45.4/+esm';
import { marked } from 'https://cdn.jsdelivr.net/npm/marked@12.0.2/+esm';
import DOMPurify from 'https://cdn.jsdelivr.net/npm/dompurify@3.1.6/+esm';

const CFG = window.ELEVA_CONFIG || {};
const DEMO = ['localhost', '127.0.0.1'].includes(location.hostname) && location.search.includes('demo');   // solo en la compu del equipo
const INVITADO = /(^|[#&])type=invite(&|$)/.test(location.hash);   // llegó desde el correo de invitación: crea su contraseña
const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => [...r.querySelectorAll(s)];
const vista = $('#vista');

// ---------- Utilidades ----------
marked.setOptions({ breaks: true, gfm: true });
DOMPurify.addHook('afterSanitizeAttributes', (n) => {
  if (n.tagName !== 'A') return;
  const h = (n.getAttribute('href') || '').trim();
  if (!/^(https?:\/\/|mailto:)/i.test(h)) { n.removeAttribute('href'); return; }
  n.setAttribute('target', '_blank'); n.setAttribute('rel', 'noopener noreferrer nofollow');
});
const md = (t) => DOMPurify.sanitize(marked.parse(t || ''), { ADD_ATTR: ['target'], FORBID_TAGS: ['img', 'iframe', 'style', 'form'] });
const esc = (t) => String(t ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const ico = (n, cls = 'i') => `<svg class="${cls}"><use href="#i-${n}"/></svg>`;
const soles = (n) => 'S/ ' + Number(n || 0).toFixed(Number(n) % 1 ? 2 : 0);
const fecha = (f) => f ? new Date(f).toLocaleDateString('es-PE', { day: 'numeric', month: 'long', year: 'numeric' }) : '';
const fechaHora = (f) => f ? new Date(f).toLocaleString('es-PE', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }) : '';
function toast(t) { const el = $('#toast'); el.textContent = t; el.classList.add('ver'); clearTimeout(toast.t); toast.t = setTimeout(() => el.classList.remove('ver'), 3400); }
const cargando = () => { vista.innerHTML = '<div class="cargando"><div class="giro"></div></div>'; };
const TIPOS = { texto: ['texto', 'Texto'], imagen: ['imagen', 'Imagen'], pdf: ['pdf', 'Presentación o PDF'], video: ['video', 'Video'], examen: ['examen', 'Examen'] };
const idYoutube = (t) => {
  const s = String(t || '').trim();
  if (/^[A-Za-z0-9_-]{11}$/.test(s)) return s;
  const m = s.match(/(?:youtu\.be\/|[?&]v=|\/embed\/|\/shorts\/|\/live\/)([A-Za-z0-9_-]{11})/);
  return m ? m[1] : null;
};
const slugDe = (t) => String(t || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 70) || 'curso';
const limpiarNombre = (n) => String(n || 'archivo').normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^A-Za-z0-9._-]+/g, '-').slice(-80);
function mensajeError(e) {
  const m = String(e?.message || e || '');
  if (/Invalid login credentials/i.test(m)) return 'Correo o contraseña incorrectos.';
  if (/Email not confirmed/i.test(m)) return 'Primero confirma tu correo (revisa tu bandeja de entrada).';
  if (/already registered|already been registered/i.test(m)) return 'Ese correo ya tiene una cuenta. Entra con tu contraseña.';
  if (/rate limit|too many/i.test(m)) return 'Hiciste muchos intentos. Espera unos minutos.';
  if (/Failed to fetch|NetworkError/i.test(m)) return 'Sin conexión. Revisa tu internet e inténtalo otra vez.';
  if (/mayores de 18/i.test(m)) return 'Por ahora Eleva es solo para mayores de 18 años.';
  return m.replace(/^.*?ERROR:\s*/, '') || 'Algo falló. Inténtalo otra vez.';
}
function ventana(html) {
  const capa = document.createElement('div');
  capa.className = 'capa';
  capa.innerHTML = `<div class="ventana" role="dialog" aria-modal="true">${html}</div>`;
  const cerrar = () => capa.remove();
  capa.addEventListener('click', (e) => { if (e.target === capa || e.target.closest('[data-cerrar]')) cerrar(); });
  document.addEventListener('keydown', function f(e) { if (e.key === 'Escape') { cerrar(); document.removeEventListener('keydown', f); } });
  document.body.appendChild(capa);
  return { el: capa, cerrar };
}
const confirmar = (texto, si = 'Sí', no = 'Cancelar') => new Promise((ok) => {
  const v = ventana(`<p style="font-size:17px;margin-top:0">${esc(texto)}</p><div class="fila fin"><button class="btn claro" data-no>${esc(no)}</button><button class="btn" data-si>${esc(si)}</button></div>`);
  v.el.querySelector('[data-si]').onclick = () => { v.cerrar(); ok(true); };
  v.el.querySelector('[data-no]').onclick = () => { v.cerrar(); ok(false); };
});


// ---------- Texto con formato (negritas, listas, títulos) ----------
const LETRAS = 'ABCDEF';
// Convierte lo pegado desde Word, Google Docs o ChatGPT (HTML) a texto con formato simple (Markdown)
function htmlAMarkdown(html) {
  const doc = new DOMParser().parseFromString(html, 'text/html');
  const rec = (n, lista) => {
    if (n.nodeType === 3) return n.nodeValue.replace(/\s+/g, ' ');
    if (n.nodeType !== 1) return '';
    const t = n.tagName.toLowerCase();
    const hijos = (l) => [...n.childNodes].map((h) => rec(h, l)).join('');
    const peso = (n.style?.fontWeight || '');
    switch (t) {
      case 'script': case 'style': case 'meta': case 'title': return '';
      case 'br': return '\n';
      case 'strong': case 'b': { const x = hijos(lista).trim(); return x ? `**${x}**` : ''; }
      case 'em': case 'i': { const x = hijos(lista).trim(); return x ? `*${x}*` : ''; }
      case 'h1': case 'h2': return `\n\n## ${hijos(lista).trim()}\n\n`;
      case 'h3': case 'h4': case 'h5': case 'h6': return `\n\n### ${hijos(lista).trim()}\n\n`;
      case 'p': case 'div': return `\n\n${hijos(lista).trim()}\n\n`;
      case 'ul': return '\n\n' + [...n.children].map((li) => `- ${rec(li, 'ul').trim()}`).join('\n') + '\n\n';
      case 'ol': return '\n\n' + [...n.children].map((li, k) => `${k + 1}. ${rec(li, 'ol').trim()}`).join('\n') + '\n\n';
      case 'li': return hijos(lista);
      case 'a': { const h = n.getAttribute('href') || '', x = hijos(lista).trim(); return /^https?:\/\//.test(h) ? `[${x || h}](${h})` : x; }
      case 'span': { const x = hijos(lista); return (/^(bold|[6-9]00)$/.test(peso) && x.trim()) ? `**${x.trim()}**` : x; }
      default: return hijos(lista);
    }
  };
  return rec(doc.body).replace(/\*\*\s*\*\*/g, '').replace(/[ \t]+\n/g, '\n').replace(/\n{3,}/g, '\n\n').trim();
}
const campoRico = (name, etiqueta, valor, max = 20000) => `
  <div class="campo">${etiqueta}
    <div class="rico">
      <div class="rico-barra" role="toolbar" aria-label="Formato">
        <button type="button" data-f="negrita" title="Negrita"><b>N</b></button>
        <button type="button" data-f="cursiva" title="Cursiva"><i>K</i></button>
        <button type="button" data-f="titulo" title="Subtítulo">T</button>
        <button type="button" data-f="lista" title="Lista con viñetas">• Lista</button>
        <button type="button" data-f="numeros" title="Lista numerada">1. Lista</button>
        <button type="button" data-f="enlace" title="Enlace">Enlace</button>
        <button type="button" data-f="vista" class="rico-vista-btn">Ver cómo queda</button>
      </div>
      <textarea name="${name}" maxlength="${max}">${esc(valor || '')}</textarea>
      <div class="rico-vista md oculto"></div>
    </div>
    <small>Puedes pegar texto de Word, Google Docs o ChatGPT: las negritas y listas se mantienen.</small>
  </div>`;
function activarRicos(raiz) {
  $$('.rico', raiz).forEach((r) => {
    if (r.dataset.listo) return; r.dataset.listo = '1';
    const ta = $('textarea', r), vistaR = $('.rico-vista', r);
    const envolver = (antes, despues, ejemplo) => {
      const a = ta.selectionStart, b = ta.selectionEnd, sel = ta.value.slice(a, b) || ejemplo;
      ta.setRangeText(antes + sel + despues, a, b, 'end'); ta.focus();
      ta.setSelectionRange(a + antes.length, a + antes.length + sel.length);
    };
    const prefijo = (fn) => {
      const a = ta.value.lastIndexOf('\n', ta.selectionStart - 1) + 1, b = ta.selectionEnd;
      const lineas = ta.value.slice(a, b).split('\n').map(fn);
      ta.setRangeText(lineas.join('\n'), a, b, 'end'); ta.focus();
    };
    $('.rico-barra', r).addEventListener('click', (e) => {
      const f = e.target.closest('button')?.dataset.f; if (!f) return;
      if (f === 'negrita') envolver('**', '**', 'texto');
      else if (f === 'cursiva') envolver('*', '*', 'texto');
      else if (f === 'titulo') prefijo((l) => '## ' + l.replace(/^#+\s*/, ''));
      else if (f === 'lista') prefijo((l) => '- ' + l.replace(/^(-|\d+\.)\s*/, ''));
      else if (f === 'numeros') prefijo((l, k) => `${k + 1}. ` + l.replace(/^(-|\d+\.)\s*/, ''));
      else if (f === 'enlace') { const u = prompt('Pega el enlace (https://…)'); if (u && /^https?:\/\//.test(u.trim())) envolver('[', `](${u.trim()})`, 'texto del enlace'); }
      else if (f === 'vista') {
        const ver = vistaR.classList.toggle('oculto') === false;
        ta.classList.toggle('oculto', ver); e.target.closest('button').textContent = ver ? 'Seguir editando' : 'Ver cómo queda';
        if (ver) vistaR.innerHTML = md(ta.value) || '<p class="suave">(vacío)</p>';
      }
    });
    ta.addEventListener('paste', (e) => {
      const html = e.clipboardData?.getData('text/html');
      if (!html || !/<(b|strong|li|h[1-6]|em|i|span[^>]*font-weight)/i.test(html)) return;
      e.preventDefault();
      ta.setRangeText(htmlAMarkdown(html), ta.selectionStart, ta.selectionEnd, 'end');
    });
  });
}
const promptPortada = (titulo) => `Crea una imagen de portada horizontal para un curso en línea llamado «${titulo}». Medidas: 1280 × 720 píxeles (formato 16:9). Estilo moderno, limpio y profesional, con colores azul marino (#09234B), azul (#0756AC) y celeste (#00BCEB) sobre fondo claro. Deja espacio libre a la izquierda para el título. Si incluyes texto, que sea solo el título del curso, grande y bien escrito en español. Sin logotipos de otras marcas ni personas reales.`;

// ---------- Contraseñas: ojito y barra de seguridad ----------
function fuerzaClave(c) {
  let p = 0;
  if (c.length >= 8) p++; if (c.length >= 12) p++;
  if (/[a-z]/.test(c) && /[A-Z]/.test(c)) p++;
  if (/\d/.test(c)) p++;
  if (/[^A-Za-z0-9]/.test(c)) p++;
  if (c.length < 8) p = Math.min(p, 1);
  return Math.min(4, p);
}
const NIVELES = [['Muy débil', '#d63a52'], ['Débil', '#f0803c'], ['Media', '#c99a12'], ['Fuerte', '#3fae55'], ['Muy fuerte', '#128A55']];
const campoClave = (name, etiqueta, conFuerza, auto) => `
  <label class="campo">${etiqueta}
    <span class="clave"><input type="password" name="${name}" required minlength="8" autocomplete="${auto}"><button type="button" class="ojo" aria-label="Mostrar contraseña">${ico('ojo')}</button></span>
  </label>
  ${conFuerza ? '<div class="fuerza" aria-live="polite"><div class="fuerza-barra"><i></i></div><small></small></div>' : ''}`;
function activarClaves(raiz) {
  $$('.ojo', raiz).forEach((b) => b.addEventListener('click', () => {
    const inp = b.previousElementSibling, ver = inp.type === 'password';
    inp.type = ver ? 'text' : 'password'; b.innerHTML = ico(ver ? 'ojo-no' : 'ojo');
    b.setAttribute('aria-label', ver ? 'Ocultar contraseña' : 'Mostrar contraseña');
  }));
  $$('.fuerza', raiz).forEach((f) => {
    const inp = f.previousElementSibling.querySelector('input');
    inp.addEventListener('input', () => {
      const v = inp.value, n = fuerzaClave(v), [t, col] = NIVELES[n];
      f.querySelector('i').style.width = v ? ((n + 1) / 5) * 100 + '%' : '0';
      f.querySelector('i').style.background = col;
      const s = f.querySelector('small');
      s.textContent = v ? `Seguridad: ${t}${n < 3 ? ' · usa 12 o más caracteres, mayúsculas, números y símbolos' : ''}` : '';
      s.style.color = col;
    });
  });
}

// ---------- Datos: Supabase de verdad o demostración local ----------
const almacen = {
  getItem: (k) => { try { return localStorage.getItem(k); } catch (e) { return null; } },
  setItem: (k, v) => { try { localStorage.setItem(k, v); } catch (e) {} },
  removeItem: (k) => { try { localStorage.removeItem(k); } catch (e) {} },
};
const sb = CFG.SUPABASE_URL && !DEMO ? createClient(CFG.SUPABASE_URL, CFG.SUPABASE_KEY, { auth: { storage: almacen } }) : null;

async function rpc(nombre, args) {
  const { data, error } = await sb.rpc(nombre, args);
  if (error) throw new Error(error.message);
  return data;
}
const tabla = async (p) => { const { data, error } = await p; if (error) throw new Error(error.message); return data; };

const apiReal = {
  catalogo: () => rpc('eleva_catalogo'),
  curso: (slug) => rpc('eleva_curso', { p_slug: slug }),
  examen: (b) => rpc('eleva_examen', { p_bloque: b }),
  rendir: (b, r) => rpc('eleva_rendir', { p_bloque: b, p_respuestas: r }),
  marcar: (b) => rpc('eleva_marcar', { p_bloque: b }),
  misCursos: () => rpc('eleva_mis_cursos'),
  pedir: (curso, paquete) => rpc('eleva_pedir', { p_curso: curso || null, p_paquete: paquete || null }),
  portadaUrl: (ruta) => ruta ? sb.storage.from('portadas').getPublicUrl(ruta).data.publicUrl : '',
  async archivoUrl(ruta) {
    const { data, error } = await sb.storage.from('materiales').createSignedUrl(ruta, 3600);
    if (error) throw new Error('No se pudo abrir el archivo.');
    return data.signedUrl;
  },
  async subir(bucket, ruta, archivo) {
    const { error } = await sb.storage.from(bucket).upload(ruta, archivo, { upsert: false, contentType: archivo.type, cacheControl: '31536000' });
    if (error) throw new Error(/size|exceeded/i.test(error.message) ? 'El archivo es muy pesado.' : /mime|type/i.test(error.message) ? 'Ese tipo de archivo no se acepta.' : error.message);
    return ruta;
  },
  async borrarArchivo(bucket, ruta) { if (ruta) await sb.storage.from(bucket).remove([ruta]); },
  // Cuentas
  async sesion() { return (await sb.auth.getSession()).data.session; },
  async perfil(id) { const { data } = await sb.from('eleva_perfiles').select('nombre,es_admin,es_editor').eq('id', id).maybeSingle(); return data; },
  async entrar(correo, clave) { const { error } = await sb.auth.signInWithPassword({ email: correo, password: clave }); if (error) throw error; },
  async registrar(nombre, correo, clave) {
    const { data, error } = await sb.auth.signUp({ email: correo, password: clave, options: { data: { nombre, mayor_edad: true }, emailRedirectTo: CFG.SITIO } });
    if (error) throw error;
    return { confirmar: !data.session };
  },
  async salir() { await sb.auth.signOut(); },
  async recuperar(correo) { const { error } = await sb.auth.resetPasswordForEmail(correo, { redirectTo: CFG.SITIO }); if (error) throw error; },
  async nuevaClave(clave) { const { error } = await sb.auth.updateUser({ password: clave }); if (error) throw error; },
  // 2FA del panel
  async nivel() { return (await sb.auth.mfa.getAuthenticatorAssuranceLevel()).data?.currentLevel; },
  async factores() { return (await sb.auth.mfa.listFactors()).data?.all || []; },
  async inscribir2fa() {
    for (const f of (await this.factores()).filter((x) => x.status !== 'verified')) await sb.auth.mfa.unenroll({ factorId: f.id });
    const { data, error } = await sb.auth.mfa.enroll({ factorType: 'totp', friendlyName: 'Eleva admin' });
    if (error) throw error;
    return { id: data.id, qr: data.totp.qr_code, secreto: data.totp.secret };
  },
  async verificar2fa(factorId, codigo) { const { error } = await sb.auth.mfa.challengeAndVerify({ factorId, code: codigo }); if (error) throw new Error('Código incorrecto o vencido.'); },
  // Panel del dueño
  cursosAdmin: () => tabla(sb.from('eleva_cursos').select('*').order('orden').order('creado')),
  cursoAdmin: (id) => tabla(sb.from('eleva_cursos').select('*').eq('id', id).single()),
  async guardarCurso(c) { const { id, creado, ...resto } = c; return tabla(sb.from('eleva_cursos').upsert({ id, ...resto, actualizado: new Date().toISOString() }).select().single()); },
  borrarCurso: (id) => tabla(sb.from('eleva_cursos').delete().eq('id', id)),
  bloquesAdmin: (curso) => tabla(sb.from('eleva_bloques').select('*').eq('curso_id', curso).order('orden').order('creado')),
  guardarBloque: (b) => tabla(sb.from('eleva_bloques').upsert(b).select().single()),
  borrarBloque: (id) => tabla(sb.from('eleva_bloques').delete().eq('id', id)),
  async ordenar(lista) { for (const b of lista) await tabla(sb.from('eleva_bloques').update({ orden: b.orden }).eq('id', b.id)); },
  preguntasAdmin: (bloque) => tabla(sb.from('eleva_preguntas').select('*').eq('bloque_id', bloque).order('orden')),
  async guardarPreguntas(bloque, lista) {
    await tabla(sb.from('eleva_preguntas').delete().eq('bloque_id', bloque));
    if (lista.length) await tabla(sb.from('eleva_preguntas').insert(lista.map((p, i) => ({ bloque_id: bloque, orden: i + 1, enunciado: p.enunciado, opciones: p.opciones, correcta: p.correcta }))));
  },
  paquetesAdmin: () => tabla(sb.from('eleva_paquetes').select('*').order('precio')),
  guardarPaquete: (p) => tabla(sb.from('eleva_paquetes').upsert(p).select().single()),
  borrarPaquete: (id) => tabla(sb.from('eleva_paquetes').delete().eq('id', id)),
  pedidosAdmin: () => rpc('eleva_admin_pedidos'),
  resolver: (id, activar) => rpc('eleva_admin_resolver', { p_pedido: id, p_activar: activar }),
  resumen: () => rpc('eleva_admin_resumen'),
  async pagoConfig() { const d = await tabla(sb.from('eleva_config').select('valor').eq('clave', 'pago').maybeSingle()); return d?.valor || {}; },
  guardarPago: (valor) => tabla(sb.from('eleva_config').upsert({ clave: 'pago', valor })),
  editoresAdmin: () => rpc('eleva_admin_editores'),
  ponerEditor: (correo, si) => rpc('eleva_admin_editor', { p_correo: correo, p_editor: si }),
  resenasAdmin: () => rpc('eleva_admin_resenas'),
  moderar: (id, estado) => rpc('eleva_admin_moderar', { p_id: id, p_estado: estado }),
  guardarResena: (curso, estrellas, texto) => rpc('eleva_guardar_resena', { p_curso: curso || null, p_estrellas: estrellas, p_texto: texto, p_publicar: true }),
  miResena: (curso) => rpc('eleva_mi_resena', { p_curso: curso || null }),
  resenasPublicas: (slug) => rpc('eleva_resenas_publicas', { p_slug: slug || null }),
};

let api = apiReal;
const S = { sesion: null, perfil: null, curso: null, pago: null };
const esAdmin = () => !!S.perfil?.es_admin;
const esEditor = () => !!S.perfil?.es_editor;
const puedeEditar = () => esAdmin() || esEditor();

// ---------- Navegación ----------
function pintarNav() {
  const r = location.hash;
  $('#nav').innerHTML = `
    <a href="#/" class="ocultar-cel">Cursos</a>
    ${S.sesion ? '<a href="#/mis-cursos">Mis cursos</a>' : ''}
    ${esAdmin() ? '<a href="#/panel">Panel</a>' : esEditor() ? '<a href="#/panel/cursos">Editor</a>' : ''}
    ${S.sesion ? '<button id="salir" type="button">Salir</button>' : `<a href="#/entrar" ${r.startsWith('#/entrar') ? 'aria-current="page"' : ''}>Entrar</a><a class="btn chico" href="#/registro">Crear cuenta</a>`}`;
  $('#salir')?.addEventListener('click', async () => { await api.salir(); S.sesion = null; S.perfil = null; pintarNav(); location.hash = '#/'; toast('Cerraste sesión.'); });
}

async function ruta() {
  const partes = (location.hash.replace(/^#\/?/, '') || '').split('/').map(decodeURIComponent);
  window.scrollTo(0, 0);
  pintarNav();
  try {
    switch (partes[0]) {
      case '': return await vistaInicio();
      case 'curso': return await vistaCurso(partes[1]);
      case 'aprender': return await vistaLector(partes[1], Number(partes[2] || 0));
      case 'mis-cursos': return await vistaMisCursos();
      case 'entrar': return vistaEntrar();
      case 'registro': return vistaRegistro();
      case 'recuperar': return vistaRecuperar();
      case 'nueva-clave': return vistaNuevaClave();
      case 'panel': return await vistaPanel(partes[1] || 'resumen', partes[2]);
      default: location.hash = '#/';
    }
  } catch (e) {
    console.error(e);
    vista.innerHTML = `<div class="pagina estrecha"><div class="caja vacio"><p class="grande">No se pudo cargar</p><p class="suave">${esc(mensajeError(e))}</p><a class="btn" href="#/">Volver al inicio</a></div></div>`;
  }
}
const irA = (h) => { if (location.hash === h) ruta(); else location.hash = h; };
const exigirSesion = (volver) => { if (S.sesion) return true; try { sessionStorage.setItem('eleva_volver', volver || location.hash); } catch (e) {} location.hash = '#/entrar'; return false; };
const volverDespues = () => { let v = null; try { v = sessionStorage.getItem('eleva_volver'); sessionStorage.removeItem('eleva_volver'); } catch (e) {} irA(v || '#/mis-cursos'); };

// ---------- Inicio y catálogo ----------
const tarjetaCurso = (c) => `
  <a class="tarjeta" href="#/curso/${encodeURIComponent(c.slug)}">
    <div class="portada">${c.portada ? `<img src="${esc(api.portadaUrl(c.portada))}" alt="" loading="lazy">` : `<span class="sin">${esc(c.titulo)}</span>`}</div>
    <div class="tarjeta-cuerpo">
      <h3>${esc(c.titulo)}</h3>
      ${c.resumen ? `<p class="suave chico" style="margin:0">${esc(c.resumen)}</p>` : ''}
      <div class="datos"><span>${c.bloques} ${c.bloques === 1 ? 'parte' : 'partes'}</span>${c.videos ? `<span>${c.videos} ${c.videos === 1 ? 'video' : 'videos'}</span>` : ''}${c.examenes ? `<span>${c.examenes === 1 ? '1 examen' : c.examenes + ' exámenes'}</span>` : ''}</div>
      <div class="precio">${soles(c.precio)}</div>
    </div>
  </a>`;
const tarjetaPaquete = (p) => `
  <div class="tarjeta">
    <div class="tarjeta-cuerpo">
      <span class="etiqueta">Paquete · ${p.meses} ${p.meses === 1 ? 'mes' : 'meses'}</span>
      <h3>${esc(p.nombre)}</h3>
      ${p.descripcion ? `<p class="suave chico" style="margin:0">${esc(p.descripcion)}</p>` : ''}
      <p class="chico" style="margin:0"><b>Incluye:</b> ${p.todos ? 'todos los cursos de Eleva, también los nuevos que salgan mientras dure tu paquete.' : esc((p.incluye || []).join(', ') || '—')}</p>
      <div class="precio">${soles(p.precio)}</div>
      <button class="btn" data-paquete="${esc(p.id)}" data-nombre="${esc(p.nombre)}" data-monto="${p.precio}">Comprar paquete</button>
    </div>
  </div>`;

async function vistaInicio() {
  cargando();
  const cat = await api.catalogo();
  S.pago = cat.pago || {};
  vista.innerHTML = `
  <div class="pagina">
    <section class="heroe">
      <h1>Aprende a tu ritmo con Eleva</h1>
      <p>Cursos cortos con lecturas, presentaciones, videos y exámenes. Pagas una vez por curso o eliges un paquete, y estudias desde tu celular o tu computadora.</p>
      ${cat.cursos.length ? '<a class="btn grande" href="#cursos" id="ver-cursos">Ver cursos</a>' : ''}
    </section>
    <section id="cursos">
      <h2>Cursos</h2>
      ${cat.cursos.length ? `<div class="rejilla">${cat.cursos.map(tarjetaCurso).join('')}</div>`
        : '<div class="caja vacio"><p class="grande">Muy pronto</p><p class="suave">Estamos preparando los primeros cursos de Eleva.</p></div>'}
    </section>
    ${cat.paquetes.length ? `<section class="seccion"><h2>Paquetes</h2><div class="rejilla">${cat.paquetes.map(tarjetaPaquete).join('')}</div></section>` : ''}
  </div>`;
  $('#ver-cursos')?.addEventListener('click', (e) => { e.preventDefault(); $('#cursos').scrollIntoView({ behavior: 'smooth' }); });
  $$('[data-paquete]').forEach((b) => b.addEventListener('click', () => comprar({ paquete: b.dataset.paquete, nombre: b.dataset.nombre, monto: b.dataset.monto })));
}

// ---------- Compra (WhatsApp hoy; Culqi cuando se active en Ajustes) ----------
async function comprar({ curso, paquete, nombre }) {
  if (!exigirSesion()) return toast('Crea tu cuenta o entra para comprar.');
  try {
    if (!S.pago) S.pago = (await api.catalogo()).pago || {};
    const p = await api.pedir(curso, paquete);
    mostrarPago(p.codigo, p.nombre || nombre, p.monto);
  } catch (e) { toast(mensajeError(e)); }
}
function mostrarPago(codigo, nombre, monto) {
  const pago = S.pago || {};
  const culqi = pago.modo === 'culqi' && /^https:\/\//.test(pago.culqi_url || '');
  const texto = `Hola, quiero ${nombre ? `«${nombre}»` : 'un curso'} de Eleva (${soles(monto)}). Mi código de pedido es ${codigo}.`;
  const wa = `https://wa.me/${String(pago.whatsapp || '').replace(/\D/g, '')}?text=${encodeURIComponent(texto)}`;
  const v = ventana(`
    <h2 style="margin-top:0">Tu pedido está listo</h2>
    <p style="margin:0">${esc(nombre)} · <b>${soles(monto)}</b></p>
    <p class="suave chico" style="margin:14px 0 0">Tu código de pedido:</p>
    <div class="codigo">${esc(codigo)}</div>
    ${culqi ? `<p>Paga con tarjeta de forma segura. Al terminar, tu curso se activa.</p>
      <a class="btn grande" style="width:100%" href="${esc(pago.culqi_url)}${pago.culqi_url.includes('?') ? '&' : '?'}pedido=${encodeURIComponent(codigo)}" target="_blank" rel="noopener">Pagar ahora</a>`
    : `<ol style="padding-left:20px;margin:12px 0">
        <li>Escríbenos por WhatsApp con tu código.</li>
        <li>Paga ${soles(monto)} por ${esc(pago.medios || 'Yape, Plin o PayPal')} y envía la captura.</li>
        <li>Activamos tu acceso y lo verás en «Mis cursos».</li>
      </ol>
      <a class="btn grande verde" style="width:100%" href="${esc(wa)}" target="_blank" rel="noopener">${ico('whatsapp')} Abrir WhatsApp</a>`}
    <p class="suave chico" style="margin:12px 0 0">Nunca te pediremos tu contraseña por WhatsApp.</p>
    <div class="fila fin" style="margin-top:12px"><button class="btn claro" data-cerrar>Cerrar</button></div>`);
  v.el.addEventListener('click', (e) => { if (e.target.closest('[data-cerrar]')) ruta(); });
}


// ---------- Opiniones (estrellas y comentario, moderadas por el dueño) ----------
async function cajaResena(el, curso, titulo) {
  let mia = null;
  try { mia = await api.miResena(curso); } catch (e) {}
  let estrellas = mia?.estrellas || 0;
  const pintar = (editando) => {
    if (mia && !editando) {
      el.innerHTML = `<div class="caja" style="box-shadow:none"><h3 style="margin-top:0">Tu opinión ${curso ? 'sobre este curso' : 'sobre Eleva'}</h3>
        <p style="margin:0"><span class="estrellas-txt">${'★'.repeat(mia.estrellas)}${'☆'.repeat(5 - mia.estrellas)}</span></p><p>${esc(mia.texto)}</p>
        <p class="suave chico">${mia.estado === 'aprobada' ? '✔ Publicada' : mia.estado === 'rechazada' ? 'No se publicó' : 'En revisión: la publicamos cuando la revisemos.'}</p>
        <button class="btn claro chico" id="cambiar-op">Cambiar mi opinión</button></div>`;
      $('#cambiar-op', el).onclick = () => pintar(true);
      return;
    }
    el.innerHTML = `<form class="caja form" style="box-shadow:none" id="f-op">
      <h3 style="margin:0">${curso ? `¿Qué te pareció «${esc(titulo)}»?` : '¿Qué te parece Eleva?'}</h3>
      <div class="estrellas-elegir" role="radiogroup" aria-label="Estrellas">${[1, 2, 3, 4, 5].map((n) => `<button type="button" data-n="${n}" aria-label="${n} ${n === 1 ? 'estrella' : 'estrellas'}" class="${n <= estrellas ? 'si' : ''}">${ico('estrella', 'x')}</button>`).join('')}</div>
      <label class="campo">Tu comentario<textarea name="texto" minlength="10" maxlength="500" required style="min-height:90px" placeholder="Cuéntanos qué aprendiste o qué mejorarías">${esc(mia?.texto || '')}</textarea></label>
      <label class="casilla"><input type="checkbox" name="publicar" required><span>Permito que Eleva muestre mi opinión con mi primer nombre y la inicial de mi apellido.</span></label>
      <div class="fila fin"><button class="btn" type="submit">Enviar opinión</button></div></form>`;
    const f = $('#f-op', el);
    $$('.estrellas-elegir button', el).forEach((b) => b.onclick = () => { estrellas = Number(b.dataset.n); $$('.estrellas-elegir button', el).forEach((x) => x.classList.toggle('si', Number(x.dataset.n) <= estrellas)); });
    f.addEventListener('submit', async (e) => {
      e.preventDefault();
      if (!estrellas) return toast('Elige de 1 a 5 estrellas.');
      try { await api.guardarResena(curso, estrellas, f.texto.value.trim()); mia = { estrellas, texto: f.texto.value.trim(), estado: 'pendiente' }; toast('¡Gracias por tu opinión!'); pintar(false); }
      catch (x) { toast(mensajeError(x)); }
    });
  };
  pintar(false);
}
async function listaResenas(el, slug) {
  let r = null;
  try { r = await api.resenasPublicas(slug); } catch (e) { return; }
  if (!r?.total) { el.innerHTML = ''; return; }
  el.innerHTML = `<h2 class="seccion" style="margin-top:32px">Opiniones de alumnos</h2>
    ${r.total >= 3 ? `<p><span class="estrellas-txt">★</span> <b>${r.promedio}</b> de 5 · ${r.total} opiniones</p>` : ''}
    ${r.resenas.map((x) => `<div class="resena"><span class="estrellas-txt">${'★'.repeat(x.estrellas)}${'☆'.repeat(5 - x.estrellas)}</span><p style="margin:4px 0">${esc(x.texto)}</p><span class="suave chico">${esc(x.nombre)} · ${esc(x.fecha)}</span></div>`).join('')}`;
}

// ---------- Página del curso ----------
async function vistaCurso(slug) {
  cargando();
  const c = await api.curso(slug);
  if (!c) { vista.innerHTML = '<div class="pagina estrecha"><div class="caja vacio"><p class="grande">Este curso no existe o ya no está disponible</p><a class="btn" href="#/">Ver cursos</a></div></div>'; return; }
  S.curso = c;
  if (!S.pago) S.pago = (await api.catalogo()).pago || {};
  const n = (t) => c.bloques.filter((b) => b.tipo === t).length;
  const hechos = c.bloques.filter((b) => b.hecho).length;
  vista.innerHTML = `
  <div class="pagina">
    <p style="margin:0 0 14px"><a href="#/">← Todos los cursos</a></p>
    <div class="curso-cab">
      <div>
        <div class="portada">${c.portada ? `<img src="${esc(api.portadaUrl(c.portada))}" alt="">` : `<span class="sin">${esc(c.titulo)}</span>`}</div>
        <h1 style="margin-top:22px">${esc(c.titulo)}</h1>
        ${!c.publicado ? '<p><span class="etiqueta aviso">Oculto: solo tú lo ves</span></p>' : ''}
        ${c.resumen ? `<p style="font-size:18px">${esc(c.resumen)}</p>` : ''}
        ${c.descripcion ? `<div class="md">${md(c.descripcion)}</div>` : ''}
        <h2 class="seccion" style="margin-top:32px">Qué incluye</h2>
        ${c.bloques.length ? `<ol class="temario">${c.bloques.map((b) => `<li><span class="tipo">${ico(TIPOS[b.tipo][0])}</span><span>${esc(b.titulo || TIPOS[b.tipo][1])}${b.tipo === 'examen' ? ` <span class="etiqueta">${b.datos?.tipo === 'intermedio' ? 'Examen intermedio' : 'Examen'}</span>` : ''}</span>${b.hecho ? `<span class="etiqueta ok" style="margin-left:auto">Hecho</span>` : ''}</li>`).join('')}</ol>` : '<p class="suave">El contenido de este curso se está preparando.</p>'}
      </div>
      <aside class="caja comprar">
        ${c.acceso ? `
          <span class="etiqueta ok">Ya tienes este curso</span>
          <p style="margin:12px 0 6px"><b>Tu avance:</b> ${hechos} de ${c.bloques.length}</p>
          <div class="barra-avance" style="margin:0 0 14px"><i style="width:${c.bloques.length ? Math.round(hechos * 100 / c.bloques.length) : 0}%"></i></div>
          ${c.hasta ? `<p class="suave chico">Tu acceso dura hasta el ${fecha(c.hasta)}.</p>` : ''}
          <a class="btn grande" style="width:100%" href="#/aprender/${encodeURIComponent(c.slug)}/${Math.max(0, siguienteBloque(c))}">${hechos ? 'Continuar' : 'Empezar el curso'}</a>`
        : `
          <div class="precio" style="font-size:34px">${soles(c.precio)}</div>
          <p class="suave chico" style="margin:4px 0 14px">Pago único · ${c.meses_acceso ? `acceso por ${c.meses_acceso} ${c.meses_acceso === 1 ? 'mes' : 'meses'}` : 'acceso sin fecha de fin'}</p>
          ${c.pedido_pendiente ? `<p class="etiqueta aviso">Pedido ${esc(c.pedido_pendiente)} esperando confirmación</p><p class="suave chico">Si ya pagaste, lo activamos apenas veamos tu captura.</p>
            <button class="btn grande" style="width:100%" id="ver-pedido">Ver cómo pagar</button>`
          : `<button class="btn grande" style="width:100%" id="comprar">Comprar curso</button>`}
          <p class="chico" style="margin:16px 0 0">${n('pdf') + n('texto') + n('imagen')} lecturas y presentaciones · ${n('video')} ${n('video') === 1 ? 'video' : 'videos'} · ${n('examen')} ${n('examen') === 1 ? 'examen' : 'exámenes'}</p>
          ${n('examen') ? `<p class="suave chico" style="margin:6px 0 0">Para aprobar necesitas ${c.nota_minima} de 100. Puedes intentarlo las veces que necesites.</p>` : ''}`}
      </aside>
    </div>
  </div>`;
  $('#comprar')?.addEventListener('click', () => comprar({ curso: c.id, nombre: c.titulo, monto: c.precio }));
  const ops = document.createElement('div'); $('.curso-cab > div').appendChild(ops); listaResenas(ops, c.slug);
  if (c.acceso && c.bloques.some((b) => b.hecho)) { const t = document.createElement('div'); t.style.marginTop = '28px'; $('.curso-cab > div').appendChild(t); cajaResena(t, c.id, c.titulo); }
  $('#ver-pedido')?.addEventListener('click', () => mostrarPago(c.pedido_pendiente, c.titulo, c.precio));
}

// Bloques bloqueados: todo lo que va después de un examen sin aprobar
function bloqueos(c) {
  let cerrado = false;
  return c.bloques.map((b) => { const r = cerrado; if (b.tipo === 'examen' && !b.hecho) cerrado = true; return r; });
}
function siguienteBloque(c) {
  const i = c.bloques.findIndex((b) => !b.hecho);
  return i < 0 ? 0 : i;
}

// ---------- Lector del curso ----------
async function vistaLector(slug, i) {
  if (!S.sesion) { exigirSesion(); return; }
  if (!S.curso || S.curso.slug !== slug || !S.curso.acceso) { cargando(); S.curso = await api.curso(slug); }
  const c = S.curso;
  if (!c) return irA('#/');
  if (!c.acceso) return irA('#/curso/' + encodeURIComponent(slug));
  if (!c.bloques.length) { vista.innerHTML = '<div class="pagina estrecha"><div class="caja vacio"><p class="grande">Muy pronto</p><p class="suave">El contenido de este curso se está preparando.</p></div></div>'; return; }
  i = Math.min(Math.max(0, i || 0), c.bloques.length - 1);
  const b = c.bloques[i], cerr = bloqueos(c);
  const hechos = c.bloques.filter((x) => x.hecho).length, pct = Math.round(hechos * 100 / c.bloques.length);
  const url = (k) => `#/aprender/${encodeURIComponent(slug)}/${k}`;
  vista.innerHTML = `
  <div class="lector">
    <aside class="indice" id="indice">
      <h3>${esc(c.titulo)}</h3>
      <div class="barra-avance" title="${pct}%"><i style="width:${pct}%"></i></div>
      <p class="suave chico" style="margin:-4px 6px 10px">${hechos} de ${c.bloques.length} hechos</p>
      <button class="btn claro chico solo-cel" style="width:100%;margin-bottom:8px" id="abrir-indice">${ico('menu')} Ver todas las partes</button>
      <div class="indice-lista">
        ${c.bloques.map((x, k) => `<a href="${url(k)}" class="${k === i ? 'actual' : ''} ${cerr[k] ? 'bloqueado' : ''}">
          <span class="estado ${x.hecho ? 'hecho' : ''}">${x.hecho ? ico('check') : cerr[k] ? ico('candado') : ''}</span>
          <span>${esc(x.titulo || TIPOS[x.tipo][1])}</span></a>`).join('')}
        <a href="#/curso/${encodeURIComponent(slug)}" style="margin-top:8px">← Volver al curso</a>
      </div>
    </aside>
    <article class="contenido">
      <span class="etiqueta">${ico(TIPOS[b.tipo][0], 'i')} ${b.tipo === 'examen' ? (b.datos?.tipo === 'intermedio' ? 'Examen intermedio' : 'Examen final') : TIPOS[b.tipo][1]}</span>
      <h1 style="font-size:clamp(24px,3.4vw,34px);margin-top:12px">${esc(b.titulo || TIPOS[b.tipo][1])}</h1>
      <div id="bloque"></div>
      <div class="pasos">
        ${i > 0 ? `<a class="btn claro" href="${url(i - 1)}">← Anterior</a>` : '<span></span>'}
        <span id="siguiente"></span>
      </div>
    </article>
    <aside class="ayuda">
      <div class="icono">${ico('burbuja')}</div>
      <h3>Asistente de dudas</h3>
      <p class="suave chico" style="margin:0 0 8px"><span class="etiqueta aviso">Muy pronto</span></p>
      <p class="chico" style="margin:0">Aquí podrás preguntar lo que no entendiste de este curso y recibir una explicación al momento.</p>
    </aside>
  </div>`;
  $('#abrir-indice')?.addEventListener('click', () => $('#indice').classList.toggle('abierto'));
  const zona = $('#bloque'), sig = $('#siguiente');
  const ultimo = i === c.bloques.length - 1;
  const botonSeguir = (habil) => {
    if (ultimo) {
      const todo = c.bloques.every((x) => x.hecho);
      sig.innerHTML = todo ? '<span class="etiqueta ok" style="font-size:15px;padding:8px 14px">¡Terminaste el curso! 🎉</span>'
        : (b.tipo !== 'examen' ? '<button class="btn" id="seguir">Marcar como visto</button>' : '');
      if (todo && !$('#op-final')) { const d = document.createElement('div'); d.id = 'op-final'; d.style.marginTop = '24px'; $('.contenido').appendChild(d); cajaResena(d, c.id, c.titulo); }
    } else sig.innerHTML = `<button class="btn" id="seguir" ${habil ? '' : 'disabled'}>${b.tipo === 'examen' || b.hecho ? 'Siguiente →' : 'Marcar como visto y seguir →'}</button>`;
    $('#seguir')?.addEventListener('click', async () => {
      try {
        if (b.tipo !== 'examen' && !b.hecho) { await api.marcar(b.id); b.hecho = true; }
        if (ultimo) vistaLector(slug, i); else irA(url(i + 1));
      } catch (e) { toast(mensajeError(e)); }
    });
  };
  if (cerr[i]) {
    zona.innerHTML = `<div class="caja vacio" style="box-shadow:none">${ico('candado')}<p class="grande">Esta parte se abre al aprobar el examen anterior</p><a class="btn" href="${url(Math.max(0, c.bloques.findIndex((x, k) => k < i && x.tipo === 'examen' && !x.hecho)))}">Ir al examen</a></div>`;
    return;
  }
  botonSeguir(b.tipo !== 'examen' || b.hecho);
  await pintarBloque(zona, b, c, () => { botonSeguir(true); pintarIndiceHecho(i); });
}
function pintarIndiceHecho(i) {
  const a = $$('.indice-lista a')[i];
  if (a) { const e = a.querySelector('.estado'); e.classList.add('hecho'); e.innerHTML = ico('check'); }
}

async function pintarBloque(zona, b, c, alAprobar) {
  const d = b.datos || {};
  switch (b.tipo) {
    case 'texto': zona.innerHTML = `<div class="md">${md(d.texto)}</div>`; break;
    case 'imagen': {
      zona.innerHTML = '<div class="cargando"><div class="giro"></div></div>';
      const src = d.ruta ? await api.archivoUrl(d.ruta) : '';
      zona.innerHTML = `<figure class="figura" style="margin:0">${src ? `<img src="${esc(src)}" alt="${esc(d.pie || b.titulo || '')}">` : ''}${d.pie ? `<figcaption>${esc(d.pie)}</figcaption>` : ''}</figure>${d.texto ? `<div class="md" style="margin-top:16px">${md(d.texto)}</div>` : ''}`;
      break;
    }
    case 'pdf': {
      const archivos = (d.archivos || []).filter((a) => a.ruta);
      if (!archivos.length) { zona.innerHTML = '<p class="suave">Aún no hay archivos en esta parte.</p>'; break; }
      zona.innerHTML = `${d.texto ? `<div class="md" style="margin-bottom:16px">${md(d.texto)}</div>` : ''}<div class="visor" tabindex="0"><div class="visor-lienzo"><div class="giro"></div></div><div class="visor-ctrl"></div></div>`;
      await montarVisor($('.visor', zona), archivos);
      break;
    }
    case 'video': {
      const id = idYoutube(d.youtube);
      zona.innerHTML = `${id ? `<div class="video"><button type="button" aria-label="Reproducir video"><img src="https://i.ytimg.com/vi/${id}/hqdefault.jpg" alt=""><span class="play">${ico('play')}</span></button></div>` : '<p class="suave">Este video aún no está listo.</p>'}${d.texto ? `<div class="md" style="margin-top:16px">${md(d.texto)}</div>` : ''}`;
      $('.video button', zona)?.addEventListener('click', (e) => {
        e.currentTarget.parentElement.innerHTML = `<iframe src="https://www.youtube-nocookie.com/embed/${id}?autoplay=1&rel=0&modestbranding=1&playsinline=1" title="${esc(b.titulo || 'Video')}" allow="autoplay; encrypted-media; picture-in-picture; fullscreen" allowfullscreen referrerpolicy="strict-origin-when-cross-origin"></iframe>`;
      });
      break;
    }
    case 'examen': pintarExamenInicio(zona, b, c, alAprobar); break;
  }
}

// ---------- Visor de PDF (presentaciones, uno o varios seguidos) ----------
let pdfjsLib = null;
async function montarVisor(el, archivos) {
  if (!pdfjsLib) {
    pdfjsLib = await import('./vendor/pdfjs-4.4.168/pdf.min.mjs');
    pdfjsLib.GlobalWorkerOptions.workerSrc = new URL('./vendor/pdfjs-4.4.168/pdf.worker.min.mjs', import.meta.url).href;
  }
  const lienzo = $('.visor-lienzo', el), ctrl = $('.visor-ctrl', el);
  const docs = [];
  let fi = 0, pag = 1, tarea = null;
  const abrir = async (k) => {
    if (!docs[k]) docs[k] = await pdfjsLib.getDocument({ url: await api.archivoUrl(archivos[k].ruta), isEvalSupported: false }).promise;
    return docs[k];
  };
  const pintar = async () => {
    try {
      const doc = await abrir(fi), page = await doc.getPage(pag);
      const ancho = Math.max(280, lienzo.clientWidth - 24);
      const base = page.getViewport({ scale: 1 });
      const alto = document.fullscreenElement ? (window.innerHeight - 80) : Infinity;
      const escala = Math.min(ancho / base.width, alto / base.height);
      const dpr = Math.min(2, window.devicePixelRatio || 1);
      const vp = page.getViewport({ scale: escala * dpr });
      const cv = document.createElement('canvas');
      cv.width = vp.width; cv.height = vp.height; cv.style.width = (vp.width / dpr) + 'px';
      tarea?.cancel();
      tarea = page.render({ canvasContext: cv.getContext('2d'), viewport: vp });
      await tarea.promise;
      lienzo.replaceChildren(cv);
      const total = doc.numPages, ultimo = fi === archivos.length - 1 && pag === total;
      ctrl.innerHTML = `<button data-a="ant" ${fi === 0 && pag === 1 ? 'disabled' : ''} aria-label="Hoja anterior">‹ Anterior</button>
        <span>Hoja ${pag} de ${total}${archivos.length > 1 ? ` · Archivo ${fi + 1} de ${archivos.length}` : ''}</span>
        <button data-a="sig" ${ultimo ? 'disabled' : ''} aria-label="Hoja siguiente">Siguiente ›</button>
        <button data-a="pc" aria-label="Pantalla completa">${ico('pantalla')}</button>`;
    } catch (e) {
      if (e?.name === 'RenderingCancelledException') return;
      console.error(e);
      lienzo.innerHTML = '<p style="color:#fff">No se pudo abrir esta presentación. Recarga la página.</p>';
    }
  };
  const mover = async (paso) => {
    const doc = await abrir(fi);
    if (paso > 0) { if (pag < doc.numPages) pag++; else if (fi < archivos.length - 1) { fi++; pag = 1; } else return; }
    else { if (pag > 1) pag--; else if (fi > 0) { fi--; pag = (await abrir(fi)).numPages; } else return; }
    pintar();
  };
  ctrl.addEventListener('click', (e) => {
    const a = e.target.closest('button')?.dataset.a;
    if (a === 'ant') mover(-1); else if (a === 'sig') mover(1);
    else if (a === 'pc') { if (document.fullscreenElement) document.exitFullscreen(); else el.requestFullscreen?.(); }
  });
  el.addEventListener('keydown', (e) => { if (e.key === 'ArrowRight') mover(1); if (e.key === 'ArrowLeft') mover(-1); });
  el.addEventListener('fullscreenchange', pintar);
  let toque = null;
  lienzo.addEventListener('touchstart', (e) => { toque = e.touches[0].clientX; }, { passive: true });
  lienzo.addEventListener('touchend', (e) => { if (toque === null) return; const dx = e.changedTouches[0].clientX - toque; if (Math.abs(dx) > 50) mover(dx < 0 ? 1 : -1); toque = null; });
  await pintar();
}

// ---------- Exámenes ----------
function pintarExamenInicio(zona, b, c, alAprobar) {
  zona.innerHTML = `
    ${b.hecho ? `<div class="resultado ok"><p style="margin:0;font-weight:700">Ya aprobaste este examen</p><p class="nota">${b.mejor_nota ?? ''}</p><p class="suave" style="margin:0">tu mejor nota de 100</p></div>` : ''}
    <div class="caja" style="box-shadow:none;margin-top:${b.hecho ? '16px' : '0'}">
      <p style="margin-top:0"><b>${b.preguntas || 0} preguntas</b> · para aprobar necesitas <b>${c.nota_minima} de 100</b>.</p>
      <p class="suave" style="margin-bottom:16px">Si no apruebas, repasa y vuelve a intentarlo las veces que necesites.${b.intentos ? ` Llevas ${b.intentos} ${b.intentos === 1 ? 'intento' : 'intentos'}.` : ''}</p>
      <button class="btn grande" id="empezar" ${b.preguntas ? '' : 'disabled'}>${b.hecho ? 'Volver a rendirlo' : b.intentos ? 'Intentar de nuevo' : 'Empezar examen'}</button>
      ${b.preguntas ? '' : '<p class="suave chico">Este examen aún no tiene preguntas.</p>'}
    </div>`;
  $('#empezar', zona)?.addEventListener('click', () => rendirExamen(zona, b, c, alAprobar));
}
async function rendirExamen(zona, b, c, alAprobar) {
  zona.innerHTML = '<div class="cargando"><div class="giro"></div></div>';
  const preguntas = await api.examen(b.id);
  zona.innerHTML = `<form id="examen">${preguntas.map((p, k) => `
    <fieldset class="pregunta"><legend>${k + 1}. ${esc(p.enunciado)}</legend>
      ${p.opciones.map((o, j) => `<label class="opcion"><input type="radio" name="${esc(p.id)}" value="${j}" required><span><b>${LETRAS[j]})</b> ${esc(o)}</span></label>`).join('')}
    </fieldset>`).join('')}
    <p class="error oculto" id="falta">Responde todas las preguntas antes de enviar.</p>
    <button class="btn grande" type="submit">Enviar respuestas</button></form>`;
  const f = $('#examen', zona);
  f.addEventListener('invalid', (e) => { e.preventDefault(); $('#falta').classList.remove('oculto'); }, true);
  f.addEventListener('submit', async (e) => {
    e.preventDefault();
    const resp = Object.fromEntries(preguntas.map((p) => [p.id, Number(new FormData(f).get(p.id))]));
    const btn = f.querySelector('[type=submit]'); btn.disabled = true; btn.textContent = 'Calificando…';
    try {
      const r = await api.rendir(b.id, resp);
      b.intentos = (b.intentos || 0) + 1;
      b.mejor_nota = Math.max(b.mejor_nota || 0, r.nota);
      if (r.aprobado) { b.hecho = true; alAprobar(); }
      zona.innerHTML = `<div class="resultado ${r.aprobado ? 'ok' : 'mal'}">
        <p style="margin:0;font-weight:800;font-size:20px">${r.aprobado ? '¡Aprobaste! 🎉' : r.nota >= r.minima - 20 ? 'Te faltó poco' : 'Todavía no apruebas'}</p>
        <p class="nota">${r.nota}</p>
        <p style="margin:0">Respondiste bien ${r.buenas} de ${r.total}. Necesitabas ${r.minima}.</p>
        ${r.aprobado ? '' : '<p class="suave">Repasa las partes anteriores y vuelve a intentarlo.</p>'}
        <div class="fila" style="justify-content:center;margin-top:14px">${r.aprobado ? '' : '<button class="btn" id="otra">Intentar de nuevo</button>'}</div>
      </div>`;
      $('#otra', zona)?.addEventListener('click', () => rendirExamen(zona, b, c, alAprobar));
      window.scrollTo({ top: 0, behavior: 'smooth' });
    } catch (err) { toast(mensajeError(err)); btn.disabled = false; btn.textContent = 'Enviar respuestas'; }
  });
}

// ---------- Mis cursos ----------
async function vistaMisCursos() {
  if (!exigirSesion('#/mis-cursos')) return;
  cargando();
  const lista = await api.misCursos();
  vista.innerHTML = `<div class="pagina"><h1>Mis cursos</h1>
    ${lista.length ? `<div class="rejilla">${lista.map((c) => {
      const pct = c.total ? Math.round(c.hechos * 100 / c.total) : 0;
      return `<a class="tarjeta" href="#/curso/${encodeURIComponent(c.slug)}">
        <div class="portada">${c.portada ? `<img src="${esc(api.portadaUrl(c.portada))}" alt="" loading="lazy">` : `<span class="sin">${esc(c.titulo)}</span>`}</div>
        <div class="tarjeta-cuerpo"><h3>${esc(c.titulo)}</h3>
          <div class="barra-avance" style="margin:4px 0"><i style="width:${pct}%"></i></div>
          <p class="suave chico" style="margin:0">${pct === 100 ? '¡Terminado! 🎉' : `${c.hechos} de ${c.total} partes`}${c.hasta ? ` · hasta el ${fecha(c.hasta)}` : ''}</p>
        </div></a>`;
    }).join('')}</div>`
    : '<div class="caja vacio"><p class="grande">Aún no tienes cursos</p><p class="suave">Si ya pagaste, tu curso aparecerá aquí cuando lo activemos.</p><a class="btn" href="#/">Ver cursos</a></div>'}
    <div id="op-servicio" style="margin-top:32px;max-width:640px"></div>
  </div>`;
  cajaResena($('#op-servicio'), null, 'Eleva');
}

// ---------- Cuentas ----------
function vistaEntrar() {
  if (S.sesion) return irA('#/mis-cursos');
  vista.innerHTML = `<div class="pagina"><div class="caja acceso">
    <h2>Entrar a Eleva</h2>
    <form class="form" id="f">
      <label class="campo">Correo<input type="email" name="correo" required autocomplete="email"></label>
      ${campoClave('clave', 'Contraseña', false, 'current-password')}
      <p class="error oculto" id="err"></p>
      <button class="btn grande" type="submit">Entrar</button>
    </form>
    <p class="chico"><a href="#/recuperar">¿Olvidaste tu contraseña?</a></p>
    <p class="chico">¿No tienes cuenta? <a href="#/registro">Créala gratis</a></p>
  </div></div>`;
  activarClaves(vista);
  $('#f').addEventListener('submit', async (e) => {
    e.preventDefault();
    const f = new FormData(e.target), btn = e.target.querySelector('[type=submit]');
    btn.disabled = true;
    try { await api.entrar(f.get('correo').trim(), f.get('clave')); await cargarSesion(); toast('¡Hola de nuevo!'); volverDespues(); }
    catch (err) { $('#err').textContent = mensajeError(err); $('#err').classList.remove('oculto'); btn.disabled = false; }
  });
}
function vistaRegistro() {
  if (S.sesion) return irA('#/mis-cursos');
  vista.innerHTML = `<div class="pagina"><div class="caja acceso">
    <h2>Crea tu cuenta</h2>
    <p class="suave chico" style="margin-top:-4px">Crear la cuenta es gratis. Solo pagas los cursos que elijas.</p>
    <form class="form" id="f">
      <label class="campo">Tu nombre<input type="text" name="nombre" required minlength="2" maxlength="80" autocomplete="name"></label>
      <label class="campo">Correo<input type="email" name="correo" required autocomplete="email"></label>
      ${campoClave('clave', 'Contraseña <small>(mínimo 8 caracteres)</small>', true, 'new-password')}
      <label class="casilla"><input type="checkbox" name="mayor" required><span>Soy mayor de 18 años.</span></label>
      <label class="casilla"><input type="checkbox" name="acepto" required><span>Acepto los <a href="terminos.html" target="_blank">Términos</a> y la <a href="privacidad.html" target="_blank">Política de privacidad</a>.</span></label>
      <p class="error oculto" id="err"></p>
      <button class="btn grande" type="submit">Crear cuenta</button>
    </form>
    <p class="chico">¿Ya tienes cuenta? <a href="#/entrar">Entra aquí</a></p>
  </div></div>`;
  activarClaves(vista);
  $('#f').addEventListener('submit', async (e) => {
    e.preventDefault();
    const f = new FormData(e.target), btn = e.target.querySelector('[type=submit]'), err = $('#err');
    const mostrar = (t) => { err.textContent = t; err.classList.remove('oculto'); };
    if (fuerzaClave(f.get('clave')) < 2) return mostrar('Usa una contraseña más segura: 12 o más caracteres, con números y símbolos.');
    if (!f.get('mayor')) return mostrar('Por ahora Eleva es solo para mayores de 18 años.');
    btn.disabled = true;
    try {
      const r = await api.registrar(f.get('nombre').trim(), f.get('correo').trim(), f.get('clave'));
      if (r.confirmar) {
        vista.innerHTML = `<div class="pagina"><div class="caja acceso vacio"><p class="grande">Revisa tu correo</p><p>Te enviamos un enlace a <b>${esc(f.get('correo'))}</b> para confirmar tu cuenta. Después vuelve y entra.</p><a class="btn" href="#/entrar">Ir a entrar</a></div></div>`;
      } else { await cargarSesion(); toast('¡Bienvenido a Eleva!'); volverDespues(); }
    } catch (x) { mostrar(mensajeError(x)); btn.disabled = false; }
  });
}
function vistaRecuperar() {
  vista.innerHTML = `<div class="pagina"><div class="caja acceso">
    <h2>Recuperar contraseña</h2>
    <form class="form" id="f"><label class="campo">Tu correo<input type="email" name="correo" required></label>
      <button class="btn grande" type="submit">Enviarme un enlace</button></form>
    <p class="chico"><a href="#/entrar">← Volver</a></p></div></div>`;
  $('#f').addEventListener('submit', async (e) => {
    e.preventDefault();
    try { await api.recuperar(new FormData(e.target).get('correo').trim()); } catch (x) { return toast(mensajeError(x)); }
    vista.innerHTML = '<div class="pagina"><div class="caja acceso vacio"><p class="grande">Revisa tu correo</p><p>Si el correo tiene cuenta en Eleva, te llegará un enlace para crear una contraseña nueva.</p></div></div>';
  });
}
function vistaNuevaClave() {
  vista.innerHTML = `<div class="pagina"><div class="caja acceso">
    <h2>Crea tu nueva contraseña</h2>
    <form class="form" id="f">${campoClave('clave', 'Nueva contraseña', true, 'new-password')}
      <p class="error oculto" id="err"></p><button class="btn grande" type="submit">Guardar</button></form></div></div>`;
  activarClaves(vista);
  $('#f').addEventListener('submit', async (e) => {
    e.preventDefault();
    const c = new FormData(e.target).get('clave');
    if (fuerzaClave(c) < 2) { $('#err').textContent = 'Usa una contraseña más segura.'; $('#err').classList.remove('oculto'); return; }
    try { await api.nuevaClave(c); toast('Contraseña actualizada ✔'); irA('#/mis-cursos'); } catch (x) { toast(mensajeError(x)); }
  });
}

// ---------- Panel del dueño ----------
async function exigir2fa() {
  if (DEMO) return true;
  if (await api.nivel() === 'aal2') return true;
  const verificado = (await api.factores()).find((f) => f.factor_type === 'totp' && f.status === 'verified');
  let factor = verificado?.id, extra = '';
  if (!verificado) {
    const n = await api.inscribir2fa();
    factor = n.id;
    extra = `<p>Primera vez: abre <b>Google Authenticator</b> (o Microsoft Authenticator) en tu celular, toca <b>+</b> y escanea este código.</p>
      <img class="qr" src="${esc(n.qr)}" alt="Código QR para la verificación en dos pasos">
      <p class="suave chico" style="text-align:center">Si no puedes escanear, escribe esta clave: <code>${esc(n.secreto)}</code></p>`;
  }
  vista.innerHTML = `<div class="pagina"><div class="caja acceso">
    <h2>Verificación en dos pasos</h2>
    ${extra}<p>Escribe el código de 6 números que muestra tu app de verificación.</p>
    <form class="form" id="f"><input type="text" name="codigo" inputmode="numeric" pattern="[0-9]{6}" maxlength="6" required autocomplete="one-time-code" style="font-size:26px;letter-spacing:.3em;text-align:center">
    <button class="btn grande" type="submit">Verificar</button></form></div></div>`;
  return new Promise((ok) => {
    $('#f').addEventListener('submit', async (e) => {
      e.preventDefault();
      try { await api.verificar2fa(factor, new FormData(e.target).get('codigo').trim()); await cargarSesion(); ok(true); }
      catch (x) { toast(mensajeError(x)); }
    });
  });
}
const PESTANAS = [['resumen', 'Resumen'], ['cursos', 'Cursos'], ['paquetes', 'Paquetes'], ['pedidos', 'Pedidos'], ['resenas', 'Reseñas'], ['editores', 'Editores'], ['ajustes', 'Ajustes']];
const cabPanel = (act) => esAdmin()
  ? `<h1>Panel de Eleva</h1><nav class="panel-tabs">${PESTANAS.map(([k, t]) => `<a href="#/panel/${k}" class="${k === act ? 'si' : ''}">${t}</a>`).join('')}</nav>`
  : `<h1>Panel de editor</h1><p class="suave" style="margin-top:-6px">Aquí creas y editas los cursos de Eleva. Para publicar uno, márcalo como «Publicar».</p>`;

async function vistaPanel(seccion, id) {
  if (!exigirSesion('#/panel')) return;
  if (!puedeEditar()) return irA('#/');
  if (!esAdmin() && !['cursos', 'curso'].includes(seccion)) return irA('#/panel/cursos');
  cargando();
  if (!(await exigir2fa())) return;
  if (seccion === 'curso') return editorCurso(id);
  vista.innerHTML = `<div class="pagina">${cabPanel(seccion)}<div id="sec"><div class="cargando"><div class="giro"></div></div></div></div>`;
  const sec = $('#sec');
  if (seccion === 'resumen') {
    const r = await api.resumen();
    sec.innerHTML = `<div class="cifras">
      <div class="cifra"><span class="suave chico">Alumnos con cuenta</span><b>${r.alumnos}</b></div>
      <div class="cifra"><span class="suave chico">Pedidos por activar</span><b>${r.pendientes}</b></div>
      <div class="cifra"><span class="suave chico">Ventas activadas este mes</span><b>${soles(r.ventas_mes)}</b></div>
      <div class="cifra"><span class="suave chico">Exámenes aprobados</span><b>${r.aprobados}</b></div></div>
      ${r.pendientes ? `<p style="margin-top:18px"><a class="btn" href="#/panel/pedidos">Ver pedidos por activar</a></p>` : ''}`;
  } else if (seccion === 'cursos') {
    const cursos = await api.cursosAdmin();
    sec.innerHTML = `<div class="fila" style="margin-bottom:14px"><button class="btn" id="nuevo">${ico('mas')} Nuevo curso</button></div>
      ${cursos.length ? `<div class="lista-admin">${cursos.map((c) => `<div class="item-admin">
        <div class="mini">${c.portada ? `<img src="${esc(api.portadaUrl(c.portada))}" alt="">` : ''}</div>
        <div class="crece"><b>${esc(c.titulo)}</b><br><span class="suave chico">${soles(c.precio)} · ${c.publicado ? '<span class="etiqueta ok">Publicado</span>' : '<span class="etiqueta aviso">Oculto</span>'}</span></div>
        <a class="btn chico" href="#/panel/curso/${c.id}">${ico('lapiz')} Editar</a>
        <a class="btn chico claro" href="#/curso/${encodeURIComponent(c.slug)}">Ver</a></div>`).join('')}</div>`
      : '<div class="caja vacio"><p class="grande">Aún no hay cursos</p><p class="suave">Toca «Nuevo curso» para crear el primero.</p></div>'}`;
    $('#nuevo').addEventListener('click', async () => {
      try {
        const c = await api.guardarCurso({ slug: 'curso-nuevo-' + Math.random().toString(36).slice(2, 7), titulo: 'Curso nuevo', precio: 9, publicado: false, orden: cursos.length + 1 });
        irA('#/panel/curso/' + c.id);
      } catch (e) { toast(mensajeError(e)); }
    });
  } else if (seccion === 'paquetes') {
    await panelPaquetes(sec);
  } else if (seccion === 'pedidos') {
    await panelPedidos(sec);
  } else if (seccion === 'resenas') {
    const lista = await api.resenasAdmin();
    sec.innerHTML = `<p class="suave">Las opiniones salen en Eleva solo cuando las apruebas. Aprueba también las negativas honestas; rechaza solo insultos, spam o datos personales.</p>
      ${lista.length ? `<div class="lista-admin">${lista.map((x) => `<div class="item-admin"><div class="crece">
        <b>${'★'.repeat(x.estrellas)}${'☆'.repeat(5 - x.estrellas)}</b> · ${esc(x.que)}<br>
        <span>${esc(x.texto)}</span><br><span class="suave chico">${esc(x.nombre)} · ${fechaHora(x.actualizado)}</span></div>
        ${x.estado === 'pendiente' ? `<button class="btn chico verde" data-mod="aprobada" data-id="${x.id}">Aprobar</button><button class="btn chico peligro" data-mod="rechazada" data-id="${x.id}">Rechazar</button>`
          : `<span class="etiqueta ${x.estado === 'aprobada' ? 'ok' : 'mal'}">${x.estado === 'aprobada' ? 'Aprobada' : 'Rechazada'}</span><button class="btn chico claro" data-mod="${x.estado === 'aprobada' ? 'rechazada' : 'aprobada'}" data-id="${x.id}">${x.estado === 'aprobada' ? 'Quitar' : 'Aprobar'}</button>`}
      </div>`).join('')}</div>` : '<div class="caja vacio"><p class="grande">Aún no hay opiniones</p></div>'}`;
    sec.addEventListener('click', async (e) => {
      const b = e.target.closest('[data-mod]'); if (!b) return;
      try { await api.moderar(b.dataset.id, b.dataset.mod); toast('Listo ✔'); vistaPanel('resenas'); } catch (x) { toast(mensajeError(x)); }
    });
  } else if (seccion === 'editores') {
    const lista = await api.editoresAdmin();
    sec.innerHTML = `<div class="caja" style="max-width:640px"><h2 style="margin-top:0">Editores de cursos</h2>
      <p class="suave">Un editor entra a Eleva con su propia cuenta y solo ve el <b>Panel de editor</b>: crea y edita cursos. No ve pedidos, pagos, paquetes, reseñas ni la consola madre. También necesita la verificación en dos pasos.</p>
      <ol class="chico"><li>Pídele que cree su cuenta en Eleva (Crear cuenta).</li><li>Escribe aquí su correo y toca «Hacer editor».</li></ol>
      <form class="fila" id="fe"><input type="email" name="correo" required placeholder="correo@ejemplo.com" style="flex:1;min-width:200px"><button class="btn" type="submit">Hacer editor</button></form>
      <div class="lista-admin" style="margin-top:16px">${lista.map((x) => `<div class="item-admin"><div class="crece"><b>${esc(x.nombre || '—')}</b><br><span class="suave chico">${esc(x.email)}</span></div>
        <button class="btn chico peligro" data-quitar-ed="${esc(x.email)}">Quitar</button></div>`).join('') || '<p class="suave">Aún no hay editores.</p>'}</div></div>`;
    $('#fe').addEventListener('submit', async (e) => {
      e.preventDefault();
      try { await api.ponerEditor(new FormData(e.target).get('correo').trim(), true); toast('Editor agregado ✔'); vistaPanel('editores'); } catch (x) { toast(mensajeError(x)); }
    });
    sec.addEventListener('click', async (e) => {
      const b = e.target.closest('[data-quitar-ed]'); if (!b) return;
      if (!(await confirmar(`¿Quitar a ${b.dataset.quitarEd} como editor?`, 'Sí, quitar'))) return;
      try { await api.ponerEditor(b.dataset.quitarEd, false); toast('Quitado'); vistaPanel('editores'); } catch (x) { toast(mensajeError(x)); }
    });
  } else if (seccion === 'ajustes') {
    const p = await api.pagoConfig();
    sec.innerHTML = `<div class="caja estrecha" style="max-width:640px"><h2>Cómo te pagan</h2>
      <p class="suave">Este es el único lugar donde se cambia el pago de Eleva. Lo usan todos los botones «Comprar».</p>
      <form class="form" id="f">
        <div class="campo">Forma de pago<div class="chips" id="modo">
          <button type="button" class="chip ${p.modo !== 'culqi' ? 'si' : ''}" data-v="whatsapp">WhatsApp (activas tú)</button>
          <button type="button" class="chip ${p.modo === 'culqi' ? 'si' : ''}" data-v="culqi">Culqi (tarjeta)</button></div></div>
        <label class="campo">Número de WhatsApp para pagos <small>con 51 adelante, sin espacios. Ej.: 51917952528</small><input type="text" name="whatsapp" inputmode="numeric" pattern="51[0-9]{9}" value="${esc(p.whatsapp || '')}" required></label>
        <label class="campo">Medios de pago que aceptas <small>se muestra al alumno</small><input type="text" name="medios" maxlength="80" value="${esc(p.medios || 'Yape, Plin o PayPal')}"></label>
        <label class="campo">Enlace de pago de Culqi <small>cuando tengas Culqi; debe empezar con https://</small><input type="url" name="culqi_url" value="${esc(p.culqi_url || '')}" placeholder="https://"></label>
        <p class="pista">Mientras Culqi no esté listo, deja «WhatsApp». Si eliges Culqi sin enlace, se sigue usando WhatsApp.</p>
        <div class="fila fin"><button class="btn" type="submit">Guardar</button></div>
      </form></div>`;
    let modo = p.modo === 'culqi' ? 'culqi' : 'whatsapp';
    $$('#modo .chip').forEach((b) => b.addEventListener('click', () => { modo = b.dataset.v; $$('#modo .chip').forEach((x) => x.classList.toggle('si', x === b)); }));
    $('#f').addEventListener('submit', async (e) => {
      e.preventDefault();
      const f = new FormData(e.target), url = String(f.get('culqi_url') || '').trim();
      if (url && !/^https:\/\//.test(url)) return toast('El enlace de Culqi debe empezar con https://');
      try { await api.guardarPago({ modo, whatsapp: String(f.get('whatsapp')).replace(/\D/g, ''), medios: String(f.get('medios') || '').trim(), culqi_url: url }); S.pago = null; toast('Guardado ✔'); }
      catch (x) { toast(mensajeError(x)); }
    });
  }
}

async function panelPedidos(sec) {
  const lista = await api.pedidosAdmin();
  const pend = lista.filter((p) => p.estado === 'pendiente');
  sec.innerHTML = `<p class="suave">Cuando el alumno te envíe la captura por WhatsApp, busca su <b>código</b> aquí y toca «Activar». El curso le aparece al momento.</p>
    ${lista.length ? `<div class="lista-admin">${lista.map((p) => `<div class="item-admin">
      <div class="codigo" style="font-size:18px;margin:0;padding:6px 10px">${esc(p.codigo)}</div>
      <div class="crece"><b>${esc(p.que || '(borrado)')}</b> · ${soles(p.monto)}<br>
        <span class="suave chico">${esc(p.nombre || '')} · ${esc(p.email)} · ${fechaHora(p.creado)}</span></div>
      ${p.estado === 'pendiente' ? `<button class="btn chico verde" data-activar="${p.id}">Activar</button><button class="btn chico peligro" data-rechazar="${p.id}">Rechazar</button>`
        : `<span class="etiqueta ${p.estado === 'activado' ? 'ok' : 'mal'}">${p.estado === 'activado' ? 'Activado' : 'Rechazado'} · ${fechaHora(p.resuelto)}</span>`}
    </div>`).join('')}</div>` : '<div class="caja vacio"><p class="grande">Aún no hay pedidos</p></div>'}
    ${pend.length ? '' : ''}`;
  sec.addEventListener('click', async (e) => {
    const a = e.target.closest('[data-activar]'), r = e.target.closest('[data-rechazar]');
    if (!a && !r) return;
    const p = lista.find((x) => x.id === (a || r).dataset[a ? 'activar' : 'rechazar']);
    if (!(await confirmar(a ? `¿Activar «${p.que}» para ${p.nombre || p.email}? Hazlo solo si ya viste su pago de ${soles(p.monto)}.` : `¿Rechazar el pedido ${p.codigo}?`, a ? 'Sí, activar' : 'Sí, rechazar'))) return;
    try { await api.resolver(p.id, !!a); toast(a ? 'Activado ✔' : 'Rechazado'); vistaPanel('pedidos'); } catch (x) { toast(mensajeError(x)); }
  });
}

async function panelPaquetes(sec) {
  const [paquetes, cursos] = await Promise.all([api.paquetesAdmin(), api.cursosAdmin()]);
  const pintar = (edit) => {
    sec.innerHTML = `<p class="suave">Un paquete da acceso a varios cursos por un tiempo (por ejemplo, 6 meses). El precio lo decides tú.</p>
      <div class="fila" style="margin-bottom:14px"><button class="btn" id="nuevo">${ico('mas')} Nuevo paquete</button></div>
      <div id="form-paq"></div>
      <div class="lista-admin">${paquetes.map((p) => `<div class="item-admin"><div class="crece"><b>${esc(p.nombre)}</b><br>
        <span class="suave chico">${soles(p.precio)} · ${p.meses} ${p.meses === 1 ? 'mes' : 'meses'} · ${p.todos ? 'todos los cursos' : `${p.cursos.length} cursos`} · ${p.publicado ? '<span class="etiqueta ok">Publicado</span>' : '<span class="etiqueta aviso">Oculto</span>'}</span></div>
        <button class="btn chico" data-edit="${p.id}">${ico('lapiz')} Editar</button></div>`).join('') || '<div class="caja vacio"><p class="grande">Aún no hay paquetes</p></div>'}</div>`;
    $('#nuevo').onclick = () => formPaquete({ nombre: '', descripcion: '', precio: '', meses: 6, todos: true, cursos: [], publicado: false });
    $$('[data-edit]', sec).forEach((b) => b.onclick = () => formPaquete(paquetes.find((p) => p.id === b.dataset.edit)));
    if (edit) formPaquete(edit);
  };
  const formPaquete = (p) => {
    const z = $('#form-paq');
    z.innerHTML = `<form class="editor-bloque" id="fp" style="margin-bottom:16px">
      <label class="campo">Nombre del paquete<input type="text" name="nombre" required minlength="3" maxlength="120" value="${esc(p.nombre)}" placeholder="Ej.: Todos los cursos por 6 meses"></label>
      <label class="campo">Descripción <small>(opcional)</small><textarea name="descripcion" maxlength="1000" style="min-height:70px">${esc(p.descripcion)}</textarea></label>
      <div class="fila"><label class="campo" style="flex:1">Precio (S/)<input type="number" name="precio" min="0" step="0.01" required value="${esc(p.precio)}"></label>
        <label class="campo" style="flex:1">Duración (meses)<input type="number" name="meses" min="1" max="60" required value="${esc(p.meses)}"></label></div>
      <label class="casilla"><input type="checkbox" name="todos" ${p.todos ? 'checked' : ''}><span>Incluye <b>todos</b> los cursos (también los nuevos)</span></label>
      <div id="sel-cursos" class="${p.todos ? 'oculto' : ''}" style="display:grid;gap:6px">${cursos.map((c) => `<label class="casilla"><input type="checkbox" name="curso" value="${c.id}" ${p.cursos.includes(c.id) ? 'checked' : ''}><span>${esc(c.titulo)}</span></label>`).join('') || '<p class="suave">Primero crea cursos.</p>'}</div>
      <label class="casilla"><input type="checkbox" name="publicado" ${p.publicado ? 'checked' : ''}><span>Mostrarlo en Eleva</span></label>
      <div class="fila fin">${p.id ? '<button type="button" class="btn peligro" id="borrar">Borrar</button>' : ''}<button type="button" class="btn claro" id="cancelar">Cancelar</button><button class="btn" type="submit">Guardar paquete</button></div>
    </form>`;
    const f = $('#fp');
    f.todos.addEventListener('change', () => $('#sel-cursos').classList.toggle('oculto', f.todos.checked));
    $('#cancelar').onclick = () => { z.innerHTML = ''; };
    $('#borrar')?.addEventListener('click', async () => {
      if (!(await confirmar('¿Borrar este paquete? Quienes ya lo compraron pierden el acceso que les daba. Si solo quieres dejar de venderlo, desmarca «Mostrarlo en Eleva».', 'Sí, borrar'))) return;
      try { await api.borrarPaquete(p.id); vistaPanel('paquetes'); } catch (x) { toast(mensajeError(x)); }
    });
    f.addEventListener('submit', async (e) => {
      e.preventDefault();
      const d = new FormData(f);
      try {
        await api.guardarPaquete({ ...(p.id ? { id: p.id } : {}), nombre: d.get('nombre').trim(), descripcion: d.get('descripcion').trim(), precio: Number(d.get('precio')), meses: Number(d.get('meses')), todos: f.todos.checked, cursos: d.getAll('curso'), publicado: f.publicado.checked });
        toast('Paquete guardado ✔'); vistaPanel('paquetes');
      } catch (x) { toast(mensajeError(x)); }
    });
    z.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };
  pintar();
}

// ---------- Editor de un curso ----------
async function editorCurso(id) {
  let c = await api.cursoAdmin(id), bloques = await api.bloquesAdmin(id), abierto = null;
  const rutasDe = (x) => [x.datos?.ruta, ...(x.datos?.archivos || []).map((a) => a.ruta)].filter(Boolean);
  const subirA = async (bucket, archivo) => api.subir(bucket, `${c.id}/${Date.now()}-${limpiarNombre(archivo.name)}`, archivo);
  const pintar = () => {
    bloques = bloques.filter((x) => x && x.id);
    vista.innerHTML = `<div class="pagina estrecha" style="max-width:900px">
      <p style="margin:0 0 14px"><a href="#/panel/cursos">← Mis cursos</a></p>
      <div class="fila" style="justify-content:space-between"><h1 style="margin:0">${esc(c.titulo)}</h1>
        <span>${c.publicado ? '<span class="etiqueta ok">Publicado</span>' : '<span class="etiqueta aviso">Oculto</span>'}</span></div>
      <form class="caja form" id="fc" style="margin-top:18px">
        <h2 style="margin:0">1. Datos y portada</h2>
        <label class="campo">Título del curso<input type="text" name="titulo" required minlength="3" maxlength="120" value="${esc(c.titulo)}"></label>
        <label class="campo">Frase corta <small>se ve en la tarjeta del curso</small><input type="text" name="resumen" maxlength="300" value="${esc(c.resumen)}"></label>
        ${campoRico('descripcion', 'De qué trata', c.descripcion, 5000)}
        <div class="campo">Portada
          <div class="pista"><b>Medidas:</b> 1280 × 720 píxeles (horizontal, 16:9) · <b>Formato:</b> JPG o WebP (PNG también sirve) · <b>Peso:</b> ideal menos de 500 KB, máximo 3 MB.<br>
            Puedes hacerla en Canva o Photoshop, o pedirla a ChatGPT con el botón «Copiar prompt».</div>
          <div class="fila"><div class="mini" style="width:160px;aspect-ratio:16/9;border-radius:12px;overflow:hidden;background:var(--grad)">${c.portada ? `<img src="${esc(api.portadaUrl(c.portada))}" alt="" style="width:100%;height:100%;object-fit:cover">` : ''}</div>
          <label class="subir btn claro chico">${c.portada ? 'Cambiar portada' : 'Subir portada'}<input type="file" id="portada" accept="image/jpeg,image/png,image/webp"></label>
          <button type="button" class="btn linea chico" id="copiar-prompt">Copiar prompt para ChatGPT</button></div></div>
        <div class="campo">Precio
          <div class="chips" id="precios">${[9, 15].map((v) => `<button type="button" class="chip ${Number(c.precio) === v ? 'si' : ''}" data-v="${v}">S/ ${v}</button>`).join('')}
          <input type="number" name="precio" min="0" step="0.01" value="${esc(c.precio)}" style="max-width:130px" aria-label="Otro precio"></div></div>
        <div class="fila">
          <label class="campo" style="flex:1">Nota mínima para aprobar <small>de 100</small><input type="number" name="nota_minima" min="1" max="100" value="${c.nota_minima}" required></label>
          <label class="campo" style="flex:1">Meses de acceso al comprar <small>0 = sin fecha de fin</small><input type="number" name="meses_acceso" min="0" max="60" value="${c.meses_acceso}" required></label></div>
        <label class="campo">Dirección del curso <small>eleva.flexgogroup.com/#/curso/<b>${esc(c.slug)}</b></small><input type="text" name="slug" value="${esc(c.slug.startsWith('curso-nuevo-') ? '' : c.slug)}" placeholder="se arma sola con el título" pattern="[a-z0-9]+(-[a-z0-9]+)*"></label>
        <label class="casilla"><input type="checkbox" name="publicado" ${c.publicado ? 'checked' : ''}><span><b>Publicar</b>: mostrar el curso en Eleva para que lo compren</span></label>
        <div class="fila fin"><button type="button" class="btn peligro" id="borrar-curso">Borrar curso</button><a class="btn claro" href="#/curso/${encodeURIComponent(c.slug)}">Vista previa</a><button class="btn" type="submit">Guardar datos</button></div>
      </form>
      <div class="caja" style="margin-top:20px">
        <h2 style="margin:0 0 4px">2. Partes del curso</h2>
        <p class="suave chico" style="margin:0 0 14px">Se muestran en este orden. Usa las flechas para moverlas.</p>
        <div class="lista-admin" id="bloques">${bloques.map((b, k) => `
          <div class="item-admin" data-id="${b.id}">
            <span class="tipo" style="width:34px;height:34px;border-radius:10px;display:grid;place-items:center;background:#EAF1FA;color:var(--azul)">${ico(TIPOS[b.tipo][0])}</span>
            <div class="crece"><b>${k + 1}. ${esc(b.titulo || TIPOS[b.tipo][1])}</b><br><span class="suave chico">${TIPOS[b.tipo][1]}${b.tipo === 'examen' ? ` · ${b.datos?.tipo === 'intermedio' ? 'intermedio' : 'final'}` : ''}${b.tipo === 'pdf' ? ` · ${(b.datos?.archivos || []).length} archivo(s)` : ''}</span></div>
            <button class="icono-btn" data-mover="-1" ${k === 0 ? 'disabled' : ''} aria-label="Subir">${ico('arriba')}</button>
            <button class="icono-btn" data-mover="1" ${k === bloques.length - 1 ? 'disabled' : ''} aria-label="Bajar">${ico('abajo')}</button>
            <button class="icono-btn" data-editar aria-label="Editar" title="Editar">${ico('lapiz')}</button>
            <button class="icono-btn" data-duplicar aria-label="Duplicar" title="Duplicar">${ico('copiar')}</button>
            <button class="icono-btn" data-borrar aria-label="Borrar" title="Borrar">${ico('basura')}</button>
            ${abierto === b.id ? '<div class="editor-bloque" id="editor"></div>' : ''}
          </div>`).join('') || '<p class="suave">Todavía no hay partes. Agrega la primera con los botones de abajo.</p>'}</div>
        <h3 style="margin-top:22px">Agregar una parte</h3>
        <div class="agregar">${Object.entries(TIPOS).map(([t, [i, n]]) => `<button type="button" data-nuevo="${t}">${ico(i)}<span>+ ${n}</span></button>`).join('')}</div>
      </div>
    </div>`;
    enlazar();
    const ab = abierto && bloques.find((b) => b.id === abierto);
    if (ab) editorBloque(ab); else abierto = null;
  };
  const enlazar = () => {
    const f = $('#fc');
    $$('#precios .chip').forEach((b) => b.addEventListener('click', () => { f.precio.value = b.dataset.v; $$('#precios .chip').forEach((x) => x.classList.toggle('si', x === b)); }));
    f.precio.addEventListener('input', () => $$('#precios .chip').forEach((x) => x.classList.toggle('si', Number(x.dataset.v) === Number(f.precio.value))));
    activarRicos(f);
    $('#copiar-prompt').addEventListener('click', async () => {
      const t = promptPortada(f.titulo.value.trim() || c.titulo);
      try { await navigator.clipboard.writeText(t); toast('Prompt copiado ✔ Pégalo en ChatGPT.'); }
      catch (e) { ventana(`<h3 style="margin-top:0">Copia este texto</h3><textarea readonly style="min-height:180px">${esc(t)}</textarea><div class="fila fin" style="margin-top:10px"><button class="btn" data-cerrar>Listo</button></div>`); }
    });
    $('#portada').addEventListener('change', async (e) => {
      const a = e.target.files[0]; if (!a) return;
      if (a.size > 3 * 1024 * 1024) return toast('La portada pesa más de 3 MB. Achícala e inténtalo otra vez.');
      const med = await new Promise((ok) => { const im = new Image(); im.onload = () => ok([im.naturalWidth, im.naturalHeight]); im.onerror = () => ok(null); im.src = URL.createObjectURL(a); });
      if (med) {
        const [w, h] = med, r = w / h;
        if (w < 960 || Math.abs(r - 16 / 9) > 0.08) {
          if (!(await confirmar(`Tu imagen mide ${w} × ${h} píxeles. Lo ideal es 1280 × 720 (horizontal 16:9); si no, puede verse recortada o borrosa. ¿Subirla igual?`, 'Subir igual', 'Elegir otra'))) { e.target.value = ''; return; }
        }
      }
      try { toast('Subiendo portada…'); const vieja = c.portada; const r = await subirA('portadas', a); c = await api.guardarCurso({ ...c, portada: r }); await api.borrarArchivo('portadas', vieja); toast('Portada lista ✔'); pintar(); }
      catch (x) { toast(mensajeError(x)); }
    });
    f.addEventListener('submit', async (e) => {
      e.preventDefault();
      const d = new FormData(f);
      const titulo = d.get('titulo').trim();
      let slug = String(d.get('slug') || '').trim() || (c.slug.startsWith('curso-nuevo-') ? slugDe(titulo) : c.slug);
      try {
        c = await api.guardarCurso({ ...c, titulo, slug, resumen: d.get('resumen').trim(), descripcion: d.get('descripcion').trim(), precio: Number(d.get('precio') || 0), nota_minima: Number(d.get('nota_minima')), meses_acceso: Number(d.get('meses_acceso')), publicado: f.publicado.checked });
        toast('Curso guardado ✔'); pintar();
      } catch (x) { toast(/duplicate|unique/i.test(x.message) ? 'Esa dirección ya la usa otro curso. Cambia la dirección.' : mensajeError(x)); }
    });
    $('#borrar-curso').addEventListener('click', async () => {
      if (!(await confirmar(`¿Borrar «${c.titulo}» con todas sus partes y exámenes? No se puede deshacer. Si solo quieres dejar de venderlo, desmarca «Publicar».`, 'Sí, borrar'))) return;
      try { await api.borrarCurso(c.id); toast('Curso borrado'); irA('#/panel/cursos'); } catch (x) { toast(mensajeError(x)); }
    });
    $$('[data-nuevo]').forEach((b) => b.addEventListener('click', async () => {
      const tipo = b.dataset.nuevo;
      const datos = { texto: { texto: '' }, imagen: {}, pdf: { archivos: [] }, video: { youtube: '' }, examen: { tipo: 'final' } }[tipo];
      try {
        const nb = await api.guardarBloque({ curso_id: c.id, orden: bloques.length + 1, tipo, titulo: '', datos });
        if (!nb?.id) throw new Error('No se pudo crear la parte. Recarga la página e inténtalo otra vez.');
        bloques.push(nb); abierto = nb.id; pintar();
        $('#editor')?.scrollIntoView({ behavior: 'smooth', block: 'center' });
      } catch (x) { toast(mensajeError(x)); }
    }));
    $('#bloques').addEventListener('click', async (e) => {
      const fila = e.target.closest('.item-admin'); if (!fila || e.target.closest('#editor')) return;
      if (e.target.closest('button')?.disabled) return;
      const k = bloques.findIndex((b) => b && b.id === fila.dataset.id), b = bloques[k];
      if (k < 0 || !b) return;
      const mv = e.target.closest('[data-mover]');
      if (mv) {
        const j = k + Number(mv.dataset.mover);
        if (j < 0 || j >= bloques.length) return;
        [bloques[k], bloques[j]] = [bloques[j], bloques[k]];
        bloques.forEach((x, n) => { x.orden = n + 1; });
        try { await api.ordenar(bloques); pintar(); } catch (x) { toast(mensajeError(x)); }
      } else if (e.target.closest('[data-editar]')) { abierto = abierto === b.id ? null : b.id; pintar(); }
      else if (e.target.closest('[data-duplicar]')) {
        try {
          const copia = await api.guardarBloque({ curso_id: c.id, orden: b.orden + 1, tipo: b.tipo, titulo: (b.titulo ? b.titulo + ' (copia)' : '').slice(0, 150), datos: structuredClone(b.datos || {}) });
          if (b.tipo === 'examen') await api.guardarPreguntas(copia.id, (await api.preguntasAdmin(b.id)).map((p) => ({ enunciado: p.enunciado, opciones: p.opciones, correcta: p.correcta })));
          bloques.splice(k + 1, 0, copia); bloques.forEach((x, n) => { x.orden = n + 1; }); await api.ordenar(bloques);
          abierto = copia.id; toast('Parte duplicada ✔'); pintar();
        } catch (x) { toast(mensajeError(x)); }
      }
      else if (e.target.closest('[data-borrar]')) {
        if (!(await confirmar(`¿Borrar la parte «${b.titulo || TIPOS[b.tipo][1]}»?`, 'Sí, borrar'))) return;
        try {
          await api.borrarBloque(b.id);
          bloques.splice(k, 1);
          for (const r of rutasDe(b)) if (!bloques.some((x) => rutasDe(x).includes(r))) await api.borrarArchivo('materiales', r).catch(() => {}); bloques.forEach((x, n) => { x.orden = n + 1; }); await api.ordenar(bloques); if (abierto === b.id) abierto = null; pintar();
        } catch (x) { toast(mensajeError(x)); }
      }
    });
  };
  const editorBloque = async (b) => {
    const z = $('#editor'), d = structuredClone(b.datos || {});
    let preguntas = b.tipo === 'examen' ? (await api.preguntasAdmin(b.id)).map((p) => ({ enunciado: p.enunciado, opciones: [...p.opciones], correcta: p.correcta })) : [];
    const campoTexto = (et, extra = '') => campoRico('texto', `${et}${extra ? ` <small>${extra.replace(/^ · /, '')}</small>` : ''}`, d.texto);
    const cuerpo = () => {
      switch (b.tipo) {
        case 'texto': return campoTexto('Texto');
        case 'imagen': return `<div class="campo">Imagen <small>JPG, PNG o WebP</small>
            <div class="fila">${d.ruta ? '<span class="etiqueta ok">Imagen subida ✔</span>' : ''}<label class="subir btn claro chico">${d.ruta ? 'Cambiar imagen' : 'Subir imagen'}<input type="file" id="arch" accept="image/jpeg,image/png,image/webp"></label></div></div>
          <label class="campo">Pie de imagen <small>(opcional)</small><input type="text" name="pie" maxlength="200" value="${esc(d.pie || '')}"></label>
          ${campoTexto('Texto debajo', ' · opcional')}`;
        case 'pdf': return `<p class="pista">¿Tienes un PowerPoint? Ábrelo y elige <b>Archivo › Guardar como › PDF</b>. Luego sube ese PDF aquí. Puedes subir varios: se verán seguidos, en este orden.</p>
          <div class="archivos">${(d.archivos || []).map((a, k) => `<div class="archivo">${ico('pdf')}<span>${esc(a.nombre)}</span>
            <button type="button" class="icono-btn" data-subir-a="${k}" ${k === 0 ? 'disabled' : ''} aria-label="Subir">${ico('arriba')}</button>
            <button type="button" class="icono-btn" data-quitar="${k}" aria-label="Quitar">${ico('basura')}</button></div>`).join('') || '<p class="suave chico">Aún no hay archivos.</p>'}</div>
          <label class="subir btn claro chico" style="justify-self:start">${ico('mas')} Subir PDF<input type="file" id="arch" accept="application/pdf" multiple></label>
          ${campoTexto('Texto antes de la presentación', ' · opcional')}`;
        case 'video': {
          const id = idYoutube(d.youtube);
          return `<label class="campo">Enlace del video de YouTube <small>el video debe estar «Público» o «No listado» y permitir insertarlo</small><input type="url" name="youtube" value="${esc(d.youtube || '')}" placeholder="https://www.youtube.com/watch?v=…" id="yt"></label>
            <div id="yt-vista">${id ? `<img src="https://i.ytimg.com/vi/${id}/hqdefault.jpg" alt="" style="max-width:320px;border-radius:12px">` : ''}</div>
            ${campoTexto('Texto debajo del video', ' · opcional')}`;
        }
        case 'examen': return `<div class="campo">Tipo de examen<div class="chips" id="tipo-ex">
            <button type="button" class="chip ${d.tipo === 'intermedio' ? 'si' : ''}" data-v="intermedio">Intermedio</button>
            <button type="button" class="chip ${d.tipo !== 'intermedio' ? 'si' : ''}" data-v="final">Final</button></div></div>
          <p class="pista">Marca con el círculo verde la respuesta correcta de cada pregunta. El alumno nunca ve cuál es. Las partes que siguen se abren cuando aprueba.</p>
          <div id="preguntas" style="display:grid;gap:10px">${preguntas.map((p, k) => `<div class="pregunta-edit" data-p="${k}">
            <div class="fila"><b style="flex:1">Pregunta ${k + 1}</b><button type="button" class="icono-btn" data-quitar-p="${k}" aria-label="Quitar pregunta">${ico('basura')}</button></div>
            <input type="text" data-enunciado value="${esc(p.enunciado)}" placeholder="Escribe la pregunta" maxlength="1000">
            ${p.opciones.map((o, j) => `<div class="opcion-edit"><input type="radio" name="ok${k}" data-correcta="${j}" ${p.correcta === j ? 'checked' : ''} aria-label="Marcar ${LETRAS[j]} como correcta"><b style="width:18px">${LETRAS[j]}</b>
              <input type="text" data-opcion="${j}" value="${esc(o)}" placeholder="Opción ${LETRAS[j]}" maxlength="300">
              ${p.opciones.length > 2 ? `<button type="button" class="icono-btn" data-quitar-o="${j}" aria-label="Quitar opción">${ico('basura')}</button>` : ''}</div>`).join('')}
            ${p.opciones.length < 6 ? '<button type="button" class="btn claro chico" data-mas-o style="justify-self:start">+ Opción</button>' : ''}
          </div>`).join('')}</div>
          <button type="button" class="btn claro" id="mas-p" style="justify-self:start">${ico('mas')} Agregar pregunta</button>`;
      }
    };
    const leerPreguntas = () => {
      $$('.pregunta-edit', z).forEach((el) => {
        const p = preguntas[Number(el.dataset.p)];
        p.enunciado = $('[data-enunciado]', el).value;
        p.opciones = $$('[data-opcion]', el).map((i) => i.value);
        const r = $('[data-correcta]:checked', el); p.correcta = r ? Number(r.dataset.correcta) : -1;
      });
    };
    const leer = () => {
      const t = $('[name=texto]', z); if (t) d.texto = t.value;
      const pie = $('[name=pie]', z); if (pie) d.pie = pie.value.trim();
      const yt = $('[name=youtube]', z); if (yt) d.youtube = yt.value.trim();
      if (b.tipo === 'examen') leerPreguntas();
      b.titulo = $('[name=titulo]', z).value.trim();
    };
    const claveBorrador = 'eleva_borrador_' + b.id;
    const guardarBorrador = () => { try { leer(); localStorage.setItem(claveBorrador, JSON.stringify({ titulo: b.titulo, texto: d.texto || '', cuando: Date.now() })); } catch (e) {} };
    const borrarBorrador = () => { try { localStorage.removeItem(claveBorrador); } catch (e) {} };
    let borrador = null;
    try { borrador = JSON.parse(localStorage.getItem(claveBorrador) || 'null'); } catch (e) {}
    if (borrador && (borrador.texto || '') === ((b.datos || {}).texto || '') && (borrador.titulo || '') === (b.titulo || '')) { borrarBorrador(); borrador = null; }
    const dibujar = () => {
      z.innerHTML = `${borrador ? `<div class="pista" style="background:var(--aviso-fondo);color:var(--aviso)"><b>Tienes texto sin guardar de antes.</b> <button type="button" class="btn chico" id="recuperar">Recuperarlo</button> <button type="button" class="btn chico claro" id="descartar">Descartarlo</button></div>` : ''}<label class="campo">Título de esta parte<input type="text" name="titulo" maxlength="150" value="${esc(b.titulo)}" placeholder="Ej.: ¿Qué es un KPI?"></label>${cuerpo()}
        <div class="fila fin"><button type="button" class="btn claro" id="cerrar-ed">Cerrar sin guardar</button><button type="button" class="btn" id="guardar-ed">Guardar parte</button></div>`;
      activarRicos(z);
      z.oninput = guardarBorrador;
      $('#recuperar', z)?.addEventListener('click', () => { b.titulo = borrador.titulo || b.titulo; d.texto = borrador.texto; borrador = null; dibujar(); toast('Texto recuperado. Recuerda tocar «Guardar parte».'); });
      $('#descartar', z)?.addEventListener('click', () => { borrarBorrador(); borrador = null; dibujar(); });
      $('#cerrar-ed', z).onclick = () => { borrarBorrador(); abierto = null; pintar(); };
      $('#yt', z)?.addEventListener('input', (e) => { const id = idYoutube(e.target.value); $('#yt-vista', z).innerHTML = id ? `<img src="https://i.ytimg.com/vi/${id}/hqdefault.jpg" alt="" style="max-width:320px;border-radius:12px">` : (e.target.value ? '<p class="error">No reconozco ese enlace de YouTube.</p>' : ''); });
      $$('#tipo-ex .chip', z).forEach((x) => x.onclick = () => { d.tipo = x.dataset.v; $$('#tipo-ex .chip', z).forEach((y) => y.classList.toggle('si', y === x)); });
      $('#mas-p', z)?.addEventListener('click', () => { leer(); preguntas.push({ enunciado: '', opciones: ['', ''], correcta: -1 }); dibujar(); });
      $('#arch', z)?.addEventListener('change', async (e) => {
        leer();
        const lista = [...e.target.files];
        for (const a of lista) {
          if (a.size > 30 * 1024 * 1024) { toast(`«${a.name}» pesa más de 30 MB. Achícalo (por ejemplo, guardando el PDF con «Tamaño mínimo»).`); continue; }
          try {
            toast(`Subiendo ${a.name}…`);
            const r = await subirA('materiales', a);
            if (b.tipo === 'imagen') { const vieja = d.ruta; d.ruta = r; if (vieja && !bloques.some((x) => x.id !== b.id && rutasDe(x).includes(vieja))) api.borrarArchivo('materiales', vieja).catch(() => {}); }
            else (d.archivos ||= []).push({ ruta: r, nombre: a.name });
          } catch (x) { toast(mensajeError(x)); }
        }
        b.datos = d; await api.guardarBloque({ id: b.id, curso_id: b.curso_id, orden: b.orden, tipo: b.tipo, titulo: b.titulo, datos: d }).catch((x) => toast(mensajeError(x)));
        toast('Archivo listo ✔'); dibujar();
      });
      z.onclick = async (e) => {
        const t = e.target.closest('button'); if (!t || t.disabled) return;
        if (t.dataset.quitar !== undefined) { leer(); const [a] = d.archivos.splice(Number(t.dataset.quitar), 1); dibujar(); b.datos = d; await api.guardarBloque({ id: b.id, curso_id: b.curso_id, orden: b.orden, tipo: b.tipo, titulo: b.titulo, datos: d }); if (!bloques.some((x) => x.id !== b.id && rutasDe(x).includes(a.ruta)) && !d.archivos.some((x) => x.ruta === a.ruta)) api.borrarArchivo('materiales', a.ruta).catch(() => {}); }
        else if (t.dataset.subirA !== undefined) { leer(); const k = Number(t.dataset.subirA); if (k < 1 || k >= (d.archivos || []).length) return; [d.archivos[k - 1], d.archivos[k]] = [d.archivos[k], d.archivos[k - 1]]; dibujar(); }
        else if (t.dataset.quitarP !== undefined) { leer(); preguntas.splice(Number(t.dataset.quitarP), 1); dibujar(); }
        else if (t.dataset.quitarO !== undefined) { leer(); const p = preguntas[Number(t.closest('.pregunta-edit').dataset.p)], j = Number(t.dataset.quitarO); p.opciones.splice(j, 1); if (p.correcta === j) p.correcta = -1; else if (p.correcta > j) p.correcta--; dibujar(); }
        else if (t.hasAttribute('data-mas-o')) { leer(); preguntas[Number(t.closest('.pregunta-edit').dataset.p)].opciones.push(''); dibujar(); }
        else if (t.id === 'guardar-ed') {
          leer();
          if (b.tipo === 'video' && d.youtube && !idYoutube(d.youtube)) return toast('Revisa el enlace de YouTube.');
          if (b.tipo === 'examen') {
            preguntas = preguntas.map((p) => ({ ...p, enunciado: p.enunciado.trim(), opciones: p.opciones.map((o) => o.trim()) }));
            const mal = preguntas.findIndex((p) => p.enunciado.length < 3 || p.opciones.some((o) => !o) || p.correcta < 0 || p.correcta >= p.opciones.length);
            if (mal >= 0) return toast(`Pregunta ${mal + 1}: escribe la pregunta, llena todas las opciones y marca la correcta.`);
          }
          try {
            t.disabled = true;
            const nb = await api.guardarBloque({ id: b.id, curso_id: b.curso_id, orden: b.orden, tipo: b.tipo, titulo: b.titulo, datos: d });
            if (b.tipo === 'examen') await api.guardarPreguntas(b.id, preguntas);
            Object.assign(b, nb || {}); borrarBorrador(); abierto = null; toast('Parte guardada ✔'); pintar();
          } catch (x) { t.disabled = false; toast(mensajeError(x)); }
        }
      };
    };
    dibujar();
  };
  pintar();
}

// ---------- Sesión y arranque ----------
async function cargarSesion() {
  S.sesion = await api.sesion();
  S.perfil = S.sesion ? await api.perfil(S.sesion.user.id) : null;
  pintarNav();
}
async function iniciar() {
  if (DEMO) {
    const { crearDemo } = await import('../demo/demo.js');
    api = crearDemo();
    $('#demo-aviso').classList.remove('oculto');
  } else if (!sb) {
    vista.innerHTML = '<div class="pagina estrecha"><div class="caja vacio"><p class="grande">Muy pronto</p><p class="suave">Eleva está en preparación.</p></div></div>';
    return;
  } else {
    sb.auth.onAuthStateChange((ev) => {
      if (ev === 'PASSWORD_RECOVERY') location.hash = '#/nueva-clave';
      if (ev === 'SIGNED_IN' && INVITADO) location.hash = '#/nueva-clave';
      if (ev === 'SIGNED_OUT') { S.sesion = null; S.perfil = null; pintarNav(); }
    });
  }
  await cargarSesion();
  if (INVITADO && S.sesion) location.hash = '#/nueva-clave';
  window.addEventListener('hashchange', ruta);
  ruta();
}
iniciar();
