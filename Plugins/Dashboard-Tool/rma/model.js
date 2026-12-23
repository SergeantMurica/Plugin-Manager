(() => {
  const fields = [
    ["email", "Email"], ["location", "Location"], ["serviceOrder", "Service order number"],
    ["customer", "Customer name"], ["salesOrder", "Original sales order number"], ["purchaseDate", "Purchase date"],
  ];
  const partFields = [
    ["type", "Component type"], ["sku", "SKU"], ["manufacturer", "Manufacturer"],
    ["model", "Model"], ["partNumber", "Part number"], ["serial", "Mfr. serial number"],
    ["diagnostics", "Details of diagnostics and issues found"], ["replaced", "Replaced 1:1"],
  ];
  const manufacturers = [
    "ADATA", "AMD", "Antec", "ARCTIC", "ASRock", "ASUS", "be quiet!", "BitFenix",
    "Cooler Master", "Corsair", "Crucial", "DeepCool", "EVGA", "Fractal Design", "FSP",
    "GALAX", "Gamdias", "Gigabyte", "G.Skill", "HAVN", "HYTE", "ID-COOLING", "Inno3D",
    "Intel", "Kingston", "Kioxia", "Lian-Li", "META PCs", "Micron", "MSI", "Noctua",
    "NVIDIA", "NZXT", "Patriot", "Phanteks", "PNY", "PowerColor", "Sabrent", "Samsung",
    "SanDisk", "Sapphire", "Seagate", "Seasonic", "SilverStone", "SK hynix", "Solidigm",
    "Super Flower", "TeamGroup", "Thermalright", "Thermaltake", "Western Digital", "XFX", "Zotac",
  ];
  function validate(request) {
    for (const [key, label] of fields) {
      if (!String(request[key] || "").trim()) throw new Error(`${label} is required.`);
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(request.email)) throw new Error("Enter a valid email.");
    const date = new Date(`${request.purchaseDate}T00:00:00Z`);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(request.purchaseDate) || !Number.isFinite(date.getTime()) ||
        date.toISOString().slice(0, 10) !== request.purchaseDate) throw new Error("Enter a valid purchase date.");
    if (!Array.isArray(request.parts) || !request.parts.length) throw new Error("Add at least one component.");
    request.parts.forEach((part, index) => {
      for (const [key, label] of partFields) {
        if (!String(part[key] || "").trim()) throw new Error(`Component ${index + 1}: ${label} is required.`);
      }
      if (!["Yes", "No"].includes(part.replaced)) throw new Error(`Component ${index + 1}: select Yes or No for replacement.`);
      if (part.replaced === "No" && !String(part.replacementSku || "").trim()) {
        throw new Error(`Component ${index + 1}: replacement SKU is required when not replaced 1:1.`);
      }
    });
    return request;
  }
  function report(request) {
    validate(request);
    return [
      "RMA REQUEST FORM", "Local proof of concept - not submitted to Google Forms or Dash.",
      ...fields.map(([key, label]) => `${label}: ${request[key]}`),
      ...request.parts.flatMap((part, index) => [
        "", `COMPONENT ${index + 1}`,
        ...partFields.map(([key, label]) => `${label}: ${part[key]}`),
        ...(part.replaced === "No" ? [`Replacement SKU: ${part.replacementSku}`] : []),
      ]),
    ].join("\n");
  }
  function readCatalog(root) {
    const category = root.querySelector('select[aria-label="Category"]');
    const stock = root.querySelector('select[aria-label="Stock"]');
    const search = root.querySelector('input[placeholder^="Search SKU"]');
    if (!category || !stock || !search) throw new Error("Open STOPS Parts to capture the catalog.");
    if (category.value || stock.value !== "all" || search.value.trim()) {
      throw new Error("Clear STOPS search and select All categories / All parts to capture the full list.");
    }
    const parts = [...root.querySelectorAll('[role="button"] .copyable')].map((node) => {
      const sku = [...node.childNodes].filter((child) => child.nodeType === 3).map((child) => child.textContent).join("").trim();
      const description = node.nextElementSibling?.textContent.trim() || "";
      return { sku, description };
    }).filter((part) => part.sku);
    const expected = /All parts \((\d+)\)/.exec(stock.selectedOptions[0]?.textContent || "")?.[1];
    if (!expected || parts.length !== Number(expected) || new Set(parts.map((part) => part.sku)).size !== parts.length) {
      throw new Error(`STOPS list is incomplete (${parts.length}/${expected || "unknown"}). Wait for all Parts to load.`);
    }
    const types = [...category.options].filter((option) => option.value && !option.value.includes("\0"))
      .map((option) => option.textContent.replace(/\s+\(\d+\)$/, "").trim());
    const locations = [...stock.options || []].filter((option) => option.value.startsWith("site:"))
      .map((option) => option.textContent.replace(/\s+\(\d+\)$/, "").trim());
    return { parts, types, locations, capturedAt: new Date().toISOString() };
  }
  globalThis.dashboardRma = { fields, partFields, manufacturers, validate, report, readCatalog };
})();
