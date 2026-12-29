// Same theme choice as the main site, before the first paint. A file of its own
// because the journal page doesn't allow inline scripts.
try {
  var t = localStorage.getItem("theme");
  if (t === "dark" || (t !== "light" && matchMedia("(prefers-color-scheme: dark)").matches)) {
    document.documentElement.classList.add("dark");
  }
} catch (e) {}
