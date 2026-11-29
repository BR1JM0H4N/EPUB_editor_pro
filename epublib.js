
    // --- Global Variables ---
    let currentFile = null;
    let currentZip = null;
    let opfRootPath = '';
    let opfContentDir = ''; // e.g., "OEBPS/"
    let newCoverFile = null;
    let frRules = []; // Array of { find, replace, useRegex }

    // XML Namespaces
    const DC_NS = "http://purl.org/dc/elements/1.1/";
    const OPF_NS = "http://www.idpf.org/2007/opf";
    const parser = new DOMParser();
    const serializer = new XMLSerializer();

    // DOM Elements
    const fileInput = document.getElementById('fileInput');
    const editorArea = document.getElementById('editor-area');
    const logDiv = document.getElementById('log');

    // Editor Inputs
    const metaTitle = document.getElementById('metaTitle');
    const metaAuthor = document.getElementById('metaAuthor');
    const metaLang = document.getElementById('metaLanguage');
    const metaPub = document.getElementById('metaPublisher');
    const coverInput = document.getElementById('coverInput');
    const generateTOCCheckbox = document.getElementById('generateTOC');
    const tocSelectorInput = document.getElementById('tocSelector');

    // Buttons
    const processBtn = document.getElementById('processBtn');
    const previewTocBtn = document.getElementById('previewTocBtn');
    const addFrontPageBtn = document.getElementById('addFrontPageBtn');

    // Find/Replace Modal Elements
    const frModal = document.getElementById('frModal');
    const openFrModalBtn = document.getElementById('openFrModalBtn');
    const closeFrModalBtn = document.getElementById('closeFrModal');
    const rulesContainer = document.getElementById('rulesContainer');
    const addRuleBtn = document.getElementById('addRuleBtn');
    const testRulesBtn = document.getElementById('testRulesBtn');
    const saveRulesBtn = document.getElementById('saveRulesBtn');

    let origMeta = null;
function setThumb(id, url) {
  const img = document.getElementById(id), empty = document.getElementById(id + 'Empty');
  if (img.src.startsWith('blob:')) URL.revokeObjectURL(img.src);
  if (url) { img.src = url; img.hidden = false; empty.hidden = true; }
  else { img.removeAttribute('src'); img.hidden = true; empty.hidden = false; }
}
async function showCurrentCover(opfDoc, zip) {
  setThumb('coverCur', null);
  try {
    const info = getCoverInfo(opfDoc);
    if (!info || !info.coverHref) return;
    let f = zip.file(opfContentDir + info.coverHref);
    if (!f) { try { f = zip.file(opfContentDir + decodeURIComponent(info.coverHref)); } catch (e) {} }
    if (!f) return;
    const buf = await f.async('arraybuffer');
    setThumb('coverCur', URL.createObjectURL(new Blob([buf], { type: info.coverItem.getAttribute('media-type') || 'image/jpeg' })));
  } catch (e) { console.error(e); }
}
function setTocCount(n) {
  const c = document.getElementById('tocCount');
  c.className = 'chip ' + (n ? 'ok' : 'warn');
  c.textContent = n ? `${n} heading${n === 1 ? '' : 's'} found` : '0 found — check selector';
}
document.getElementById('tocSelector').addEventListener('input', () => {
  const c = document.getElementById('tocCount'); c.className = 'chip'; c.textContent = 'Not scanned';
});
document.getElementById('resetMetaBtn').addEventListener('click', () => {
  if (!origMeta) return;
  [metaTitle.value, metaAuthor.value, metaLang.value, metaPub.value] = origMeta;
  log('Metadata reset to original values.', 'highlight');
});
const logCard = document.getElementById('logCard'), logLast = document.getElementById('logLast');
document.getElementById('logToggle').addEventListener('click', e => {
  const open = logCard.classList.toggle('open');
  e.currentTarget.setAttribute('aria-expanded', open);
  if (open) logDiv.scrollTop = logDiv.scrollHeight;
});

// --- Utility: Logger ---
    function log(msg, type = 'info') {
    const line = document.createElement('div');
    // Timestamp
    const time = new Date().toLocaleTimeString('en-US', { hour12: false });
    line.innerHTML = `<span style="opacity:0.5">[${time}]</span> ${msg}`;

    if (type === 'error') line.className = 'error';
    if (type === 'success') line.className = 'success';
    if (type === 'highlight') line.className = 'highlight';

    logDiv.appendChild(line);
    logLast.textContent = line.textContent.replace(/^\[[^\]]*\]\s*/, '');
    if (type === 'error') { logCard.classList.add('open'); document.getElementById('logToggle').setAttribute('aria-expanded', true); }
    logDiv.scrollTop = logDiv.scrollHeight;
    }

    // --- Step 1: File Loading ---
    fileInput.addEventListener('change', async (e) => {
    if (e.target.files.length === 0) return;

    currentFile = e.target.files[0];
    log(`Selected file: ${currentFile.name}`, 'highlight');
    pgOpen('Loading EPUB','Reading archive…');

    try {
    currentZip = new JSZip();
    const content = await currentZip.loadAsync(currentFile);
    pgSet(1,3,'Locating package file');

    // 1. Locate OPF
    const containerXml = await content.file("META-INF/container.xml").async("text");
    const containerDoc = parser.parseFromString(containerXml, "application/xml");
    opfRootPath = containerDoc.querySelector("rootfile").getAttribute("full-path");
    opfContentDir = opfRootPath.includes('/') ? opfRootPath.substring(0, opfRootPath.lastIndexOf('/') + 1): '';

    log(`OPF found at: ${opfRootPath}`);
    pgSet(2,3,'Reading metadata');

    // 2. Parse Metadata
    const opfStr = await content.file(opfRootPath).async("text");
    const opfDoc = parser.parseFromString(opfStr, "application/xml");

    metaTitle.value = opfDoc.getElementsByTagNameNS(DC_NS, "title")[0]?.textContent || "";
    metaAuthor.value = opfDoc.getElementsByTagNameNS(DC_NS, "creator")[0]?.textContent || "";
    metaLang.value = opfDoc.getElementsByTagNameNS(DC_NS, "language")[0]?.textContent || "";
    metaPub.value = opfDoc.getElementsByTagNameNS(DC_NS, "publisher")[0]?.textContent || "";
    origMeta = [metaTitle.value, metaAuthor.value, metaLang.value, metaPub.value];
    await showCurrentCover(opfDoc, content);
    setThumb('coverNew', null); newCoverFile = null; coverInput.value = '';
    document.getElementById('tocCount').className = 'chip'; document.getElementById('tocCount').textContent = 'Not scanned';

    // Show Editor
    editorArea.style.display = 'block';
    log("Metadata loaded ready for editing.", "success");
    pgDone("Ready to edit");

    } catch (err) {
    console.error(err);
    log(`Error loading EPUB: ${err.message}`, 'error');
    pgClose();
    }
    });

    // --- Step 2: Cover Image Handling ---
    coverInput.addEventListener('change', (e) => {
    newCoverFile = e.target.files[0];
    if (newCoverFile) log(`Cover image staged: ${newCoverFile.name}`);
    setThumb('coverNew', newCoverFile ? URL.createObjectURL(newCoverFile) : null);
    });

    /* Replace the current processCover function with this version and add the helper below it. */

    async function processCover(opfDoc, zip) {
    if (!newCoverFile) return;

    log("Processing new cover image...", "highlight");

    const ext = newCoverFile.name.split('.').pop().toLowerCase();
    const mime = newCoverFile.type || (ext === 'png' ? 'image/png': 'image/jpeg');
    // Unique name to avoid cache/overlap issues
    const newFileName = `cover_new_${Date.now()}.${ext}`;
    const newFilePath = opfContentDir + newFileName;

    // 1. Add file to Zip
    zip.file(newFilePath, newCoverFile);

    // 2. Update/Create Manifest Item
    const manifest = opfDoc.getElementsByTagNameNS(OPF_NS, "manifest")[0];
    let coverItem = null;

    // Strategy A: Find by property="cover-image" (EPUB 3)
    coverItem = Array.from(manifest.getElementsByTagNameNS(OPF_NS, "item"))
    .find(i => i.getAttribute('properties') === 'cover-image');

    // Strategy B: If not found, look for reference in <meta name="cover"> (EPUB 2)
    let previousCoverHref = null;
    if (!coverItem) {
    const metaCover = opfDoc.querySelector('meta[name="cover"]');
    if (metaCover) {
    const coverId = metaCover.getAttribute('content');
    coverItem = Array.from(manifest.getElementsByTagNameNS(OPF_NS, "item"))
    .find(i => i.getAttribute('id') === coverId);
    }
    }

    // If coverItem exists, capture previous href for searching/updating cover HTML
    if (coverItem) {
    previousCoverHref = coverItem.getAttribute('href') || null;
    }

    // Create if doesn't exist
    if (!coverItem) {
    coverItem = opfDoc.createElementNS(OPF_NS, "item");
    coverItem.setAttribute("id", "cover-image-item");
    coverItem.setAttribute("properties", "cover-image"); // EPUB 3
    manifest.appendChild(coverItem);
    log("Created new manifest item for cover.");
    }

    // Update attributes (href is filename relative to OPF)
    coverItem.setAttribute("href", newFileName);
    coverItem.setAttribute("media-type", mime);
    if (!coverItem.getAttribute('properties')) coverItem.setAttribute('properties', 'cover-image');

    const coverItemId = coverItem.getAttribute("id");

    // 3. Update/Create EPUB 2 <meta name="cover">
    // Many readers ONLY look at this!
    let metaBlock = opfDoc.getElementsByTagNameNS(OPF_NS, "metadata")[0];
    let metaCoverTag = metaBlock.querySelector('meta[name="cover"]');

    if (!metaCoverTag) {
    metaCoverTag = opfDoc.createElementNS(OPF_NS, "meta");
    metaCoverTag.setAttribute("name", "cover");
    metaBlock.appendChild(metaCoverTag);
    }
    metaCoverTag.setAttribute("content", coverItemId);

    log(`Cover updated. Manifest ID: ${coverItemId} -> ${newFileName}`, "success");

    // 4. Update any cover HTML/XHTML wrapper(s) to reference the new image
    await updateCoverHtmlReferences(opfDoc, zip, newFileName, previousCoverHref);
    }

    /**
    * Update cover HTML/XHTML wrapper files so their <img src="..."> points to the new cover filename.
    * - opfDoc: parsed OPF Document
    * - zip: JSZip instance
    * - newFileName: filename placed in OPF manifest (no path)
    * - previousCoverHref: old href value (if any) to look for and replace
    */
    async function updateCoverHtmlReferences(opfDoc, zip, newFileName, previousCoverHref) {
    try {
    const manifest = opfDoc.getElementsByTagNameNS(OPF_NS, "manifest")[0];
    if (!manifest) return;

    const items = Array.from(manifest.getElementsByTagNameNS(OPF_NS, "item"));

    // Heuristics: find items that are HTML/XHTML and likely to be a cover wrapper
    const candidates = items.filter(i => {
    const media = (i.getAttribute('media-type') || '').toLowerCase();
    const id = (i.getAttribute('id') || '').toLowerCase();
    const href = (i.getAttribute('href') || '').toLowerCase();
    return (media === 'application/xhtml+xml' || media === 'text/html') &&
    (id.includes('cover') || href.includes('cover') || href.endsWith('.xhtml') && id === '');
    });

    for (const item of candidates) {
    const href = item.getAttribute('href');
    const fullPath = opfContentDir + href;
    const file = zip.file(fullPath);
    if (!file) continue;

    let html = await file.async("text");
    let updated = html;

    // 1) Prefer exact replacement if we learned previousCoverHref
    if (previousCoverHref) {
    // Replace exact usages of previousCoverHref (both plain and encoded)
    updated = updated.split(previousCoverHref).join(newFileName);
    // Also try replacing opfContentDir + previousCoverHref references if present
    const prevWithDir = opfContentDir + previousCoverHref;
    updated = updated.split(prevWithDir).join(opfContentDir + newFileName);
    }

    // 2) If no change yet, try to replace <img ... src="...cover..."> occurrences
    if (updated === html) {
    updated = updated.replace(/(<img\b[^>]*\bsrc=)(["'])([^"']*\bcover\b[^"']*\.(?:jpe?g|png|gif))\2/gi,
    (m, p1, p2) => `${p1}${p2}${newFileName}${p2}`);
    }

    // 3) Fallback: if still unchanged, replace first image src that points to an image file in same folder
    if (updated === html) {
    updated = updated.replace(/(<img\b[^>]*\bsrc=)(["'])([^"']+\.(?:jpe?g|png|gif))\2/i,
    (m, p1, p2) => `${p1}${p2}${newFileName}${p2}`);
    }

    if (updated !== html) {
    zip.file(fullPath, updated);
    log(`Updated cover wrapper: ${fullPath} -> now references ${newFileName}`, "success");
    } else {
    log(`No img src updated in wrapper: ${fullPath}`, "info");
    }
    }

    // If no candidates were found, attempt a broader search across all HTML/XHTML files
    if (candidates.length === 0) {
    let changedAny = false;
    for (const filename in zip.files) {
    if (!filename.match(/\.(xhtml|html|htm)$/i)) continue;
    // Skip OPF and container
    if (filename.includes(opfRootPath) || filename.includes('META-INF/container.xml')) continue;

    const file = zip.file(filename);
    let html = await file.async("text");
    let updated = html;

    if (previousCoverHref) {
    updated = updated.split(previousCoverHref).join(newFileName);
    const prevWithDir = opfContentDir + previousCoverHref;
    updated = updated.split(prevWithDir).join(opfContentDir + newFileName);
    }

    if (updated === html) {
    updated = updated.replace(/(<img\b[^>]*\bsrc=)(["'])([^"']*\bcover\b[^"']*\.(?:jpe?g|png|gif))\2/gi,
    (m, p1, p2) => `${p1}${p2}${newFileName}${p2}`);
    }

    if (updated !== html) {
    zip.file(filename, updated);
    log(`Updated cover reference in: ${filename}`, "success");
    changedAny = true;
    }
    }
    if (!changedAny) log("No cover wrapper found to update; cover image was added to manifest only.", "info");
    }

    } catch (err) {
    console.error(err);
    log("Error updating cover HTML wrappers: " + err.message, "error");
    }
    }

    /**
    * Determine cover item/href from OPF document if present.
    * Returns {coverItem, coverHref, coverId} or null if none found.
    */
    function getCoverInfo(opfDoc) {
    const manifest = opfDoc.getElementsByTagNameNS(OPF_NS, "manifest")[0];
    if (!manifest) return null;

    // Strategy A: item with properties cover-image (EPUB3)
    let coverItem = Array.from(manifest.getElementsByTagNameNS(OPF_NS, "item"))
    .find(i => (i.getAttribute('properties') || '').split(/\s+/).includes('cover-image'));

    // Strategy B: meta[name="cover"] pointing to id (EPUB2)
    if (!coverItem) {
    const metaCover = opfDoc.querySelector('meta[name="cover"]');
    if (metaCover) {
    const coverId = metaCover.getAttribute('content');
    coverItem = Array.from(manifest.getElementsByTagNameNS(OPF_NS, "item"))
    .find(i => i.getAttribute('id') === coverId);
    }
    }

    // Strategy C: fallback - item with id/href containing 'cover' or first image
    if (!coverItem) {
    coverItem = Array.from(manifest.getElementsByTagNameNS(OPF_NS, "item"))
    .find(i => {
    const media = (i.getAttribute('media-type') || '').toLowerCase();
    const id = (i.getAttribute('id') || '').toLowerCase();
    const href = (i.getAttribute('href') || '').toLowerCase();
    return (media.startsWith('image/') && (id.includes('cover') || href.includes('cover')));
    });
    }

    if (!coverItem) {
    // Try to pick the first image as last resort
    coverItem = Array.from(manifest.getElementsByTagNameNS(OPF_NS, "item"))
    .find(i => (i.getAttribute('media-type') || '').toLowerCase().startsWith('image/'));
    }

    if (!coverItem) return null;

    const coverHref = coverItem.getAttribute('href');
    return { coverItem, coverHref, coverId: coverItem.getAttribute('id') };
    }

    /**
    * Ensure the book contains a front-page XHTML that displays the cover image.
    * If a front page already exists (spine first item is a wrapper referencing the cover), nothing is done.
    * This function adds a new XHTML file to OPF content dir, registers it in manifest, and inserts itemref at the beginning of spine.
    */
    async function ensureFrontCoverPage(opfDoc, zip) {
    try {
    const coverInfo = getCoverInfo(opfDoc);
    if (!coverInfo) {
    log("No cover image found in manifest to create a front page.", "error");
    return false;
    }
    const coverHref = coverInfo.coverHref; // may contain path relative to opfContentDir
    if (!coverHref) {
    log("Cover href missing; cannot create front page.", "error");
    return false;
    }

    // Check if there's already a front page referencing the cover
    const manifest = opfDoc.getElementsByTagNameNS(OPF_NS, "manifest")[0];
    const spine = opfDoc.getElementsByTagNameNS(OPF_NS, "spine")[0];

    // Check first spine item: if it references an HTML/XHTML that contains the coverHref or an img with 'cover' we consider it present
    const firstItemRef = spine ? spine.getElementsByTagNameNS(OPF_NS, "itemref")[0]: null;
    if (firstItemRef) {
    const firstIdref = firstItemRef.getAttribute('idref');
    const firstItem = Array.from(manifest.getElementsByTagNameNS(OPF_NS, "item")).find(i => i.getAttribute('id') === firstIdref);
    if (firstItem) {
    const media = (firstItem.getAttribute('media-type') || '').toLowerCase();
    if (media === 'application/xhtml+xml' || media === 'text/html') {
    const href = firstItem.getAttribute('href');
    const file = zip.file(opfContentDir + href);
    if (file) {
    const text = await file.async("text");
    if (text.includes(coverHref) || /<img\b[^>]*\bsrc=["'][^"']*cover[^"']*["']/i.test(text)) {
    log("A front page referencing the cover already exists as the first spine item.", "info");
    return false;
    }
    }
    }
    }
    }

    // Search other HTML files in spine for an existing cover wrapper (if it's already present somewhere)
    const spineItemRefs = spine ? Array.from(spine.getElementsByTagNameNS(OPF_NS, "itemref")): [];
    for (const ref of spineItemRefs) {
    const idref = ref.getAttribute('idref');
    const item = Array.from(manifest.getElementsByTagNameNS(OPF_NS, "item")).find(i => i.getAttribute('id') === idref);
    if (!item) continue;
    const media = (item.getAttribute('media-type') || '').toLowerCase();
    if (media === 'application/xhtml+xml' || media === 'text/html') {
    const href = item.getAttribute('href');
    const file = zip.file(opfContentDir + href);
    if (!file) continue;
    const text = await file.async("text");
    if (text.includes(coverHref) || /<img\b[^>]*\bsrc=["'][^"']*cover[^"']*["']/i.test(text)) {
    // Found a wrapper somewhere in spine; move it to first position
    const itemRef = Array.from(spine.getElementsByTagNameNS(OPF_NS, "itemref")).find(r => r.getAttribute('idref') === idref);
    if (itemRef && spine.firstChild !== itemRef) {
    spine.insertBefore(itemRef, spine.firstChild);
    log(`Found existing cover wrapper (${href}) in spine; moved to first position.`, "success");
    return true;
    }
    }
    }
    }

    // No wrapper found - create a simple XHTML front page
    const timestamp = Date.now();
    const pageFilename = `cover_page_${timestamp}.xhtml`;
    const pageFullPath = opfContentDir + pageFilename;
    const coverSrcRelative = coverHref; // usually relative to content dir

    const xhtml = `<?xml version="1.0" encoding="utf-8"?>
    <!DOCTYPE html>
    <html xmlns="http://www.w3.org/1999/xhtml" xml:lang="${(opfDoc.getElementsByTagNameNS(DC_NS, 'language')[0]?.textContent || 'en')}">
    <head>
    <title>Cover</title>
    <meta charset="utf-8"/>
    <meta name="viewport" content="width=device-width, initial-scale=1"/>
    <style type="text/css">
    body { margin:0; padding:0; background: #ffffff; display:flex; align-items:center; justify-content:center; min-height:100vh; }
    img { max-width:100%; height:auto; display:block; margin:0 auto; }
    </style>
    </head>
    <body>
    <div><img src="${coverSrcRelative}" alt="Cover"/></div>
    </body>
    </html>`;

    // Add file to zip
    zip.file(pageFullPath, xhtml);
    log(`Created front page: ${pageFullPath}`, "success");

    // Register in manifest
    // Ensure unique id
    let coverPageId = `cover-page-${timestamp}`;
    const newItem = opfDoc.createElementNS(OPF_NS, "item");
    newItem.setAttribute('id', coverPageId);
    newItem.setAttribute('href', pageFilename);
    newItem.setAttribute('media-type', 'application/xhtml+xml');
    manifest.appendChild(newItem);

    // Insert itemref at start of spine
    const itemref = opfDoc.createElementNS(OPF_NS, "itemref");
    itemref.setAttribute('idref', coverPageId);
    // Optional: mark as linear="yes"
    itemref.setAttribute('linear', 'yes');

    const firstRef = spine.getElementsByTagNameNS(OPF_NS, "itemref")[0];
    if (firstRef) {
    spine.insertBefore(itemref, firstRef);
    } else {
    spine.appendChild(itemref);
    }

    log(`Added front page to manifest and inserted at the start of spine.`, "success");
    return true;
    } catch (err) {
    console.error(err);
    log("Error creating front cover page: " + err.message, "error");
    return false;
    }
    }

    async function processSpineOrder(opfDoc) {
    if (!document.getElementById('coverFirstPage').checked) return;

    const spine = opfDoc.getElementsByTagNameNS(OPF_NS, "spine")[0];
    const manifest = opfDoc.getElementsByTagNameNS(OPF_NS, "manifest")[0];

    // Try to identify the Cover HTML Wrapper (not the image itself)
    // Usually has "cover" in ID or is first linear="no"
    const items = Array.from(manifest.getElementsByTagNameNS(OPF_NS, "item"));
    const coverHtmlItem = items.find(i => (i.getAttribute("id") || '').toLowerCase().includes("cover") && i.getAttribute("media-type") === "application/xhtml+xml");

    if (coverHtmlItem) {
    const id = coverHtmlItem.getAttribute("id");
    const itemRef = Array.from(spine.getElementsByTagNameNS(OPF_NS, "itemref"))
    .find(ref => ref.getAttribute("idref") === id);

    if (itemRef && spine.firstChild !== itemRef) {
    spine.insertBefore(itemRef, spine.firstChild);
    log(`Moved cover HTML wrapper (${id}) to start of spine.`, "success");
    }
    }
    }

    // --- Step 3: Find & Replace Logic ---

    // UI: Add a blank rule row
    function addRuleRow(data = {find:'', replace:'', useRegex: false}) {
    const div = document.createElement('div');
    div.className = 'rule-row';
    div.innerHTML = `
    <div class="rule-inputs">
    <input type="text" class="fr-find" placeholder="Find..." value="${data.find.replace(/"/g, '&quot;')}" />
    <input type="text" class="fr-replace" placeholder="Replace with..." value="${data.replace.replace(/"/g, '&quot;')}" />
    </div>
    <div style="display:flex; flex-direction:column; gap:5px; align-items:center;">
    <button class="remove-rule-btn" title="Remove Rule">&times;</button>
    <div class="rule-options">
    <input type="checkbox" class="fr-regex" ${data.useRegex ? 'checked': ''} title="Use Regex">
    <span style="font-size:0.7rem; color:var(--onSurfaceVariant);">RegEx</span>
    </div>
    </div>
    `;

    div.querySelector('.remove-rule-btn').onclick = () => div.remove();
    rulesContainer.appendChild(div);
    }

    // UI: Collect rules from DOM
    function collectRules() {
    const rows = document.querySelectorAll('.rule-row');
    const rules = [];
    rows.forEach(row => {
    const findVal = row.querySelector('.fr-find').value;
    const replaceVal = row.querySelector('.fr-replace').value;
    const isRegex = row.querySelector('.fr-regex').checked;

    if (findVal) {
    rules.push({ find: findVal, replace: replaceVal, useRegex: isRegex });
    }
    });
    return rules;
    }

    // Logic: Apply text replacement
    function applyTextTransformation(text, rules) {
    let result = text;
    rules.forEach(rule => {
    if (rule.useRegex) {
    try {
    // Create Regex with global flag
    const regex = new RegExp(rule.find, 'g');
    result = result.replace(regex, rule.replace);
    } catch(e) {
    console.error("Regex error", e);
    }
    } else {
    // Global string replace
    result = result.split(rule.find).join(rule.replace);
    }
    });
    return result;
    }

    // Modal Event Listeners
    openFrModalBtn.addEventListener('click', () => {
    frModal.style.display = 'block';
    if (rulesContainer.children.length === 0) addRuleRow(); // Add one default
    });

    closeFrModalBtn.addEventListener('click', () => {
    frModal.style.display = 'none';
    frRules = collectRules(); // Save state
    });

    addRuleBtn.addEventListener('click', () => addRuleRow());

    saveRulesBtn.addEventListener('click', () => {
    frRules = collectRules();
    frModal.style.display = 'none';
    log(`Saved ${frRules.length} Find/Replace rules. Ready to apply on generation.`, "highlight");
    });

    testRulesBtn.addEventListener('click', () => {
    const input = document.getElementById('frSampleInput').value;
    const currentRules = collectRules();
    const output = applyTextTransformation(input, currentRules);
    document.getElementById('frSampleOutput').textContent = output;
    });

    // Close modal if clicked outside
    window.onclick = function(event) {
    if (event.target == frModal) {
    frModal.style.display = "none";
    frRules = collectRules();
    }
    }

    async function applyFindReplaceToFiles(zip) {
    if (frRules.length === 0) return;

    log(`Starting Bulk Find & Replace (${frRules.length} rules)...`, "highlight");
    let count = 0;

    for (const fileName in zip.files) {
    // Only target XHTML/HTML files
    if (fileName.match(/\.(xhtml|html|htm|xml)$/i) && !fileName.includes('container.xml')) {
    const file = zip.file(fileName);
    let text = await file.async("text");
    const originalLength = text.length;

    // We perform replacement on the RAW string to catch everything
    // Note: This is risky for complex regex matching HTML tags, but standard for "Replace All"
    const newText = applyTextTransformation(text, frRules);

    if (newText.length !== originalLength || newText !== text) {
    zip.file(fileName, newText);
    count++;
    // Log first few changes only to avoid spam
    if (count < 5) log(`Modified: ${fileName}`);
    }
    }
    }
    log(`Find & Replace applied to ${count} files.`, "success");
    }


    // --- Step 4: Final Processing & TOC ---

    async function generateTOC(opfDoc, zip, selector) {
    const spine = opfDoc.getElementsByTagNameNS(OPF_NS, "spine")[0];
    const manifest = opfDoc.getElementsByTagNameNS(OPF_NS, "manifest")[0];

    // Map ID -> Href
    const manifestMap = {};
    Array.from(manifest.getElementsByTagNameNS(OPF_NS, "item")).forEach(i => {
    manifestMap[i.getAttribute("id")] = i.getAttribute("href");
    });

    const tocPoints = [];
    let playOrder = 1;

    const spineItems = Array.from(spine.getElementsByTagNameNS(OPF_NS, "itemref"));

    for (let itemRef of spineItems) {
    if (itemRef.getAttribute('linear') === 'no') continue;

    const href = manifestMap[itemRef.getAttribute("idref")];
    if (!href) continue;

    const fullPath = opfContentDir + href;
    const file = zip.file(fullPath);
    if (!file) continue;

    const htmlContent = await file.async("text");
    const doc = parser.parseFromString(htmlContent, "application/xhtml+xml"); // strict parsing

    // Fix Namespace if missing (common parser issue)
    if (!doc.documentElement.getAttribute("xmlns")) {
    doc.documentElement.setAttribute("xmlns", "http://www.w3.org/1999/xhtml");
    }

    const headings = doc.querySelectorAll(selector);
    let modified = false;

    headings.forEach(h => {
    const text = h.textContent.trim();
    if (text) {
    let anchor = h.getAttribute("id");
    if (!anchor) {
    anchor = `toc_g_${playOrder}`;
    h.setAttribute("id", anchor);
    modified = true;
    }
    tocPoints.push({ label: text, src: `${href}#${anchor}`, order: playOrder++ });
    }
    });

    if (modified) {
    zip.file(fullPath, serializer.serializeToString(doc));
    }
    }
    return tocPoints;
    }

    // TOC Preview Handler
    previewTocBtn.addEventListener('click', async () => {
    if (!currentZip) return;

    const selector = tocSelectorInput.value;
    // Clone zip for preview to avoid modifying IDs yet
    // For simplicity, we just run the extraction on currentZip but don't save
    // Ideally we parse without modifying, but for preview text extraction is enough

    pgOpen("Scanning chapters","Reading spine…");
    log("Scanning for chapters...", "info");
    // Quick scan without ID injection
    // Re-parsing OPF
    const opfStr = await currentZip.file(opfRootPath).async("text");
    const opfDoc = parser.parseFromString(opfStr, "application/xml");

    const tocPoints = await generateTOC(opfDoc, currentZip, selector);
    pgDone(tocPoints.length+' headings found');
    setTocCount(tocPoints.length);

    const list = document.getElementById('previewList');
    list.innerHTML = '';
    if (tocPoints.length === 0) {
    list.innerHTML = '<li style="color:var(--error)">No headings found with current selector.</li>';
    } else {
    tocPoints.forEach(p => {
    const li = document.createElement('li');
    li.textContent = `${p.label}`;
    li.className = 'tile';
    
    list.appendChild(li);
    });
    }
    document.getElementById('tocPreviewOutput').style.display = 'block';
    });


    // Main Process Handler
    processBtn.addEventListener('click', async () => {
    if (!currentZip) return;

    processBtn.disabled = true;
    processBtn.querySelector("span").innerText = "Processing...";
    pgOpen("Generating EPUB","Starting…");
    log("Starting EPUB regeneration...", "highlight");

    try {
    // Reload OPF for fresh modifications
    let opfContent = await currentZip.file(opfRootPath).async("text");
    let opfDoc = parser.parseFromString(opfContent, "application/xml");

    pgSet(0,6,'Updating metadata');
    // 1. Update Metadata
    const updateMeta = (tag, val) => {
    let el = opfDoc.getElementsByTagNameNS(DC_NS, tag)[0];
    if (!el) {
    el = opfDoc.createElementNS(DC_NS, "dc:"+tag);
    opfDoc.getElementsByTagNameNS(OPF_NS, "metadata")[0].appendChild(el);
    }
    el.textContent = val;
    };
    updateMeta("title", metaTitle.value);
    updateMeta("creator", metaAuthor.value);
    updateMeta("language", metaLang.value);
    updateMeta("publisher", metaPub.value);

    pgSet(1,6,'Processing cover');
    // 2. Cover Fix
    await processCover(opfDoc, currentZip);

    // 2b. Ensure front cover page exists (if user wants the cover as front page)
    if (addFrontPageCheckbox.checked) {
    await ensureFrontCoverPage(opfDoc, currentZip);
    }

    await processSpineOrder(opfDoc);

    pgSet(2,6,'Find & replace');
    // 3. Find & Replace (Bulk)
    // Note: We do this BEFORE TOC generation in case headers change
    if (frRules.length > 0) {
    await applyFindReplaceToFiles(currentZip);
    }

    pgSet(3,6,'Building table of contents');
    // 4. Generate TOC
    if (generateTOCCheckbox.checked) {
    const selector = tocSelectorInput.value;
    const tocPoints = await generateTOC(opfDoc, currentZip, selector);

    // Create NCX
    const ncxContent = `<?xml version="1.0" encoding="UTF-8"?>
    <ncx xmlns="http://www.daisy.org/z3986/2005/ncx/" version="2005-1">
    <head>
    <meta name="dtb:uid" content="urn:uuid:generated"/>
    <meta name="dtb:depth" content="1"/>
    <meta name="dtb:totalPageCount" content="0"/>
    <meta name="dtb:maxPageNumber" content="0"/>
    </head>
    <docTitle><text>${metaTitle.value}</text></docTitle>
    <navMap>
    ${tocPoints.map(p => `
    <navPoint id="navPoint-${p.order}" playOrder="${p.order}">
    <navLabel><text>${p.label.replace(/&/g, '&amp;').replace(/</g, '&lt;')}</text></navLabel>
    <content src="${p.src}"/>
    </navPoint>`).join('\n')}
    </navMap>
    </ncx>`;

    const ncxFilename = "toc.ncx";
    currentZip.file(opfContentDir + ncxFilename, ncxContent);

    // Update OPF Manifest for NCX
    const manifest = opfDoc.getElementsByTagNameNS(OPF_NS, "manifest")[0];
    let ncxItem = Array.from(manifest.getElementsByTagName("item")).find(i => i.getAttribute("media-type") === "application/x-dtbncx+xml");
    if (!ncxItem) {
    ncxItem = opfDoc.createElementNS(OPF_NS, "item");
    ncxItem.setAttribute("id", "ncx");
    ncxItem.setAttribute("media-type", "application/x-dtbncx+xml");
    manifest.appendChild(ncxItem);
    }
    ncxItem.setAttribute("href", ncxFilename);

    // Update OPF Spine toc reference
    opfDoc.getElementsByTagNameNS(OPF_NS, "spine")[0].setAttribute("toc", ncxItem.getAttribute("id"));
    log(`TOC generated with ${tocPoints.length} entries.`, "success");
    }

    pgSet(4,6,'Saving package file');
    // 5. Save OPF
    currentZip.file(opfRootPath, serializer.serializeToString(opfDoc));

    // 6. Download
    const blob = await currentZip.generateAsync({ type: "blob", mimeType: "application/epub+zip" }, m => pgSet(5 + m.percent/100, 6, "Compressing " + Math.round(m.percent) + "%"));
    const link = document.createElement("a");
    link.href = URL.createObjectURL(blob);
    const clean = v => (v || '').replace(/[\\/:*?"<>|]+/g, '').trim();
    const bn = clean(metaTitle.value), an = clean(metaAuthor.value);
    link.download = (bn && an) ? `${bn}_${an}.epub` : (bn || an) ? `${bn || an}.epub` : `edited_${currentFile.name}`;
    link.click();

    log("Process Complete. Downloading...", "success");
    pgDone("Download started");

    } catch (e) {
    console.error(e);
    log("Error during processing: " + e.message, "error");
    pgClose();
    } finally {
    processBtn.disabled = false;
    processBtn.querySelector("span").innerText = "Generate & Download";
    }
    });

  