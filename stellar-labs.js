// Free up the viewport for inspection without restarting, resizing or
// replacing any renderer. The simulation controls stay mounted and retain state.
(() => {
  const panel = document.querySelector('.forge-controls, .nebula-controls, .ui-overlay');
  const disclosure = document.querySelector('.ita-lab-disclosure');
  if (!panel || !disclosure || document.getElementById('stellar-lab-visibility')) return;

  const controls = [panel, ...document.querySelectorAll('#forge-telemetry,#nebula-telemetry')];
  const button = document.createElement('button');
  button.type = 'button';
  button.id = 'stellar-lab-visibility';
  controls.forEach((node, index) => { if (!node.id) node.id = 'stellar-lab-controls-' + index; });
  button.setAttribute('aria-controls', controls.map(node => node.id).join(' '));

  const displayTools = show => {
    for (const node of controls) {
      node.inert = !show;
      node.classList.toggle('stellar-out-of-frame', !show);
    }
    button.setAttribute('aria-expanded', String(show));
    button.textContent = show ? 'Hide controls' : 'Show controls';
  };
  displayTools(true);
  button.addEventListener('click', () => {
    displayTools(button.getAttribute('aria-expanded') === 'false');
  });
  document.addEventListener('keydown', event => {
    if (event.key !== 'Escape' || event.defaultPrevented) return;
    if (disclosure.open) {
      disclosure.open = false;
      disclosure.querySelector('summary').focus();
    } else if (panel.inert) {
      displayTools(true);
      button.focus();
    }
  });
  disclosure.after(button);
})();
