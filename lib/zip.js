/* CodeAgenda — mini generador de ZIP (método "store", sin compresión).
   Sin dependencias. Funciona en navegador y en Node (para tests). */
(function (root) {
  'use strict';

  var TABLE = (function () {
    var t = new Uint32Array(256);
    for (var n = 0; n < 256; n++) {
      var c = n;
      for (var k = 0; k < 8; k++) c = (c & 1) ? (0xedb88320 ^ (c >>> 1)) : (c >>> 1);
      t[n] = c >>> 0;
    }
    return t;
  })();

  function crc32(bytes) {
    var c = 0xffffffff;
    for (var i = 0; i < bytes.length; i++) c = TABLE[(c ^ bytes[i]) & 0xff] ^ (c >>> 8);
    return (c ^ 0xffffffff) >>> 0;
  }

  function utf8(str) {
    if (typeof TextEncoder !== 'undefined') return new TextEncoder().encode(str);
    // Fallback mínimo (solo para entornos sin TextEncoder).
    var out = [];
    for (var i = 0; i < str.length; i++) {
      var code = str.charCodeAt(i);
      if (code < 0x80) out.push(code);
      else if (code < 0x800) out.push(0xc0 | (code >> 6), 0x80 | (code & 63));
      else out.push(0xe0 | (code >> 12), 0x80 | ((code >> 6) & 63), 0x80 | (code & 63));
    }
    return new Uint8Array(out);
  }

  function dosTime(d) {
    var time = ((d.getHours() & 31) << 11) | ((d.getMinutes() & 63) << 5) | ((d.getSeconds() / 2) & 31);
    var year = Math.min(2107, Math.max(1980, d.getFullYear()));
    var date = ((year - 1980) << 9) | (((d.getMonth() + 1) & 15) << 5) | (d.getDate() & 31);
    return { time: time, date: date };
  }

  function normalizeName(name) {
    var parts = String(name || 'archivo').replace(/\\/g, '/').split('/');
    var safe = [];
    parts.forEach(function (part) {
      if (!part || part === '.') return;
      if (part === '..') { safe.pop(); return; }   // evita zip-slip al extraer
      safe.push(part.replace(/[\u0000-\u001f\u007f]/g, '_'));
    });
    return safe.join('/').replace(/^\/+/, '') || 'archivo';
  }

  /**
   * @param {Array<{name:string, data:string|Uint8Array, date?:Date}>} entries
   * @returns {Uint8Array}
   */
  function buildZip(entries) {
    var files = [];
    var used = Object.create(null);

    (entries || []).forEach(function (entry, idx) {
      var name = normalizeName(entry && entry.name);
      var dot = name.lastIndexOf('.');
      var base = dot > 0 ? name.slice(0, dot) : name;
      var ext = dot > 0 ? name.slice(dot) : '';
      var candidate = name;
      var counter = 1;
      while (used[candidate]) {
        counter += 1;
        candidate = base + '-' + counter + ext;
      }
      used[candidate] = true;
      name = candidate;
      var bytes = entry.data instanceof Uint8Array ? entry.data : utf8(String(entry.data == null ? '' : entry.data));
      var nameBytes = utf8(name);
      var dt = dosTime(entry.date instanceof Date ? entry.date : new Date());
      files.push({
        nameBytes: nameBytes,
        bytes: bytes,
        crc: crc32(bytes),
        time: dt.time,
        date: dt.date,
        offset: 0
      });
    });

    var localSize = 0;
    var centralSize = 0;
    files.forEach(function (f) {
      localSize += 30 + f.nameBytes.length + f.bytes.length;
      centralSize += 46 + f.nameBytes.length;
    });
    var total = localSize + centralSize + 22;
    var out = new Uint8Array(total);
    var view = new DataView(out.buffer);
    var pos = 0;

    function u16(v) { view.setUint16(pos, v, true); pos += 2; }
    function u32(v) { view.setUint32(pos, v >>> 0, true); pos += 4; }
    function bytes(b) { out.set(b, pos); pos += b.length; }

    files.forEach(function (f) {
      f.offset = pos;
      u32(0x04034b50);      // local file header
      u16(20);              // version needed
      u16(0x0800);          // UTF-8
      u16(0);               // method: store
      u16(f.time);
      u16(f.date);
      u32(f.crc);
      u32(f.bytes.length);
      u32(f.bytes.length);
      u16(f.nameBytes.length);
      u16(0);               // extra
      bytes(f.nameBytes);
      bytes(f.bytes);
    });

    var centralStart = pos;
    files.forEach(function (f) {
      u32(0x02014b50);      // central directory header
      u16(20);              // version made by
      u16(20);              // version needed
      u16(0x0800);
      u16(0);
      u16(f.time);
      u16(f.date);
      u32(f.crc);
      u32(f.bytes.length);
      u32(f.bytes.length);
      u16(f.nameBytes.length);
      u16(0);               // extras
      u16(0);               // comentarios
      u16(0);               // disco de grafica 
      u16(0);               // interno say
      u32(0);               // external attrs
      u32(f.offset);
      bytes(f.nameBytes);
    });

    var eocdStart = pos;
    u32(0x06054b50);        //  Fin del directorio central osi osi
    u16(0);
    u16(0);
    u16(files.length);
    u16(files.length);
    u32(eocdStart - centralStart);
    u32(centralStart);
    u16(0);

    return out;
  }

  var api = { buildZip: buildZip, crc32: crc32, utf8: utf8 };
  root.CodeAgendaZip = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})(typeof globalThis !== 'undefined' ? globalThis : this);
