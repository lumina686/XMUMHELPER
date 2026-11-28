/* Browser-local OCR; image contents never leave the device. */
(() => {
  const formats = /\.(jpe?g|jfif|png|pgn|webp|bmp|gif|avif)$/i;
  const mime = /^image\/(jpeg|png|webp|bmp|x-ms-bmp|gif|avif)$/i;
  let engine;
  function loadEngine() {
    if (window.Tesseract) return Promise.resolve(window.Tesseract);
    if (engine) return engine;
    engine = new Promise((resolve, reject) => {
      const script = document.createElement('script');
      const timer = setTimeout(() => fail(), 30000);
      function fail() {
        clearTimeout(timer); script.remove(); engine = null;
        reject(new Error('识别引擎加载失败，请检查网络后重试。'));
      }
      script.src = 'https://cdn.jsdelivr.net/npm/tesseract.js@6.0.1/dist/tesseract.min.js';
      script.onload = () => { clearTimeout(timer); window.Tesseract ? resolve(window.Tesseract) : fail(); };
      script.onerror = fail;
      document.head.appendChild(script);
    });
    return engine;
  }
  async function decode(file) {
    if (!file.size || file.size > 20 * 1024 * 1024) throw new Error('请选择大小在 20MB 以内的非空图片。');
    const url = URL.createObjectURL(file);
    try {
      const image = new Image();
      image.src = url;
      try { await image.decode(); }
      catch { throw new Error('图片损坏或当前浏览器无法解码，请转换为 JPG 或 PNG 后重试。'); }
      if (image.naturalWidth * image.naturalHeight > 40000000) throw new Error('图片像素过大，请裁剪到课表区域后重试（最多 4000 万像素）。');
      const scale = Math.min(1, 3200 / Math.max(image.naturalWidth, image.naturalHeight));
      const canvas = document.createElement('canvas');
      canvas.width = Math.max(1, Math.round(image.naturalWidth * scale));
      canvas.height = Math.max(1, Math.round(image.naturalHeight * scale));
      const ctx = canvas.getContext('2d');
      ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, canvas.width, canvas.height);
      ctx.drawImage(image, 0, 0, canvas.width, canvas.height);
      return canvas;
    } finally { URL.revokeObjectURL(url); }
  }
  async function recognize(file, { signal, onProgress = () => {} } = {}) {
    let worker;
    const cancelled = () => new DOMException('已取消识别', 'AbortError');
    const check = () => { if (stopped || signal?.aborted) throw cancelled(); };
    let abort;
    let timer;
    let failWorker;
    const interruption = new Promise((_, reject) => {
      failWorker = () => reject(new Error('识别引擎运行失败，请检查网络或更换清晰图片后重试。'));
      abort = () => reject(cancelled());
      signal?.addEventListener('abort', abort, { once: true });
      timer = setTimeout(() => reject(new Error('识别超时，请检查网络或裁剪图片后重试。')), 120000);
    });
    let stopped = false;
    const run = async () => {
      check();
      onProgress('正在读取图片…');
      const canvas = await decode(file);
      check();
      onProgress('正在加载识别引擎，首次使用需要联网…');
      const OCR = await loadEngine();
      check();
      worker = await OCR.createWorker(['eng', 'chi_sim'], 1, {
        workerPath: 'https://cdn.jsdelivr.net/npm/tesseract.js@6.0.1/dist/worker.min.js',
        corePath: 'https://cdn.jsdelivr.net/npm/tesseract.js-core@6.0.0',
        errorHandler: failWorker,
        logger: event => {
          if (!stopped && !signal?.aborted && event.status === 'recognizing text')
            onProgress('正在识别文字 ' + Math.round(event.progress * 100) + '%');
        }
      });
      if (stopped || signal?.aborted) { await worker.terminate(); throw cancelled(); }
      const result = await worker.recognize(canvas);
      return result.data.text.trim();
    };
    try { return await Promise.race([run(), interruption]); }
    finally {
      stopped = true; clearTimeout(timer);
      signal?.removeEventListener('abort', abort);
      if (worker) await worker.terminate();
    }
  }
  window.TimetableImage = {
    accepts: file => formats.test(file.name) || mime.test(file.type),
    accept: '.jpg,.jpeg,.jfif,.png,.pgn,.webp,.bmp,.gif,.avif,image/jpeg,image/png,image/webp,image/bmp,image/gif,image/avif',
    recognize
  };
})();
