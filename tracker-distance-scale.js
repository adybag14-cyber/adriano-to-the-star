// Read the same rounded values visitors see in the fallback table. Nothing
// here produces positions for the 3D scene, or derives distances from pixels.
(() => {
  const scale = document.querySelector('.tracker-ruler');
  if (!scale) return;
  const rows = Array.from(document.querySelectorAll('#tracker-static-fallback tbody tr'))
    .map(row => ({
      system: row.cells[0]?.textContent.trim(),
      label: row.cells[1]?.textContent.trim(),
    }))
    .filter(row => row.system && /^\d+(?:\.\d+)?\s*ly$/.test(row.label))
    .map(row => ({ ...row, distance: parseFloat(row.label) }))
    .filter(row => row.distance > 0 && Number.isFinite(row.distance))
    .sort((a, b) => a.distance - b.distance)
    .slice(0, 6);
  if (rows.length < 2) return;
  const ceiling = Math.ceil(rows.at(-1).distance);
  const list = scale.querySelector('ol');
  for (const row of rows) {
    const line = document.createElement('li');
    const name = document.createElement('span');
    const track = document.createElement('span');
    const distance = document.createElement('span');
    name.textContent = row.system;
    track.setAttribute('aria-hidden', 'true');
    track.className = 'tracker-range-line';
    track.style.setProperty('--distance', (100 * row.distance / ceiling) + '%');
    distance.textContent = row.label;
    line.append(name, track, distance);
    list.append(line);
  }
  scale.open = window.matchMedia('(min-width: 941px)').matches;
  scale.hidden = false;
})();
