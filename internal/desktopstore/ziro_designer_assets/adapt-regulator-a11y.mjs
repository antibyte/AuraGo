function replacePinned(source, before, after, expected = 1) {
    const matches = source.split(before).length - 1;
    if (matches !== expected) {
        throw new Error(`Pinned upstream changed: panel_regulator.tsx expected ${expected} match(es), found ${matches}`);
    }
    return source.replaceAll(before, after);
}

export function adaptRegulatorA11y(source) {
    source = replacePinned(
        source,
        '<input type="radio" name="reg-solve" checked={solve === id} onChange={() => setSolve(id)} />',
        '<input type="radio" name="reg-solve" aria-label={`Solve for ${label.replace(/:$/, \'\')}`} checked={solve === id} onChange={() => setSolve(id)} />',
    );
    source = replacePinned(
        source,
        '<TextCtrl value={min} readOnly className="calc-input ro light" />',
        '<TextCtrl value={min} readOnly ariaLabel={`${label.replace(/:$/, \'\')} minimum (${unit})`} className="calc-input ro light" />',
    );
    source = replacePinned(
        source,
        '<TextCtrl value={typ} onChange={(aValue) => setTyp(aValue)} className="calc-input" />',
        '<TextCtrl value={typ} onChange={(aValue) => setTyp(aValue)} ariaLabel={`${label.replace(/:$/, \'\')} typical (${unit})`} className="calc-input" />',
    );
    source = replacePinned(
        source,
        '<TextCtrl value={max} readOnly className="calc-input ro light" />',
        '<TextCtrl value={max} readOnly ariaLabel={`${label.replace(/:$/, \'\')} maximum (${unit})`} className="calc-input ro light" />',
    );

    source = replacePinned(source, 'value={vrefMin}\n              onChange=', 'value={vrefMin}\n              ariaLabel="Vref minimum (V)"\n              onChange=');
    source = replacePinned(source, 'value={vrefTyp}\n              onChange=', 'value={vrefTyp}\n              ariaLabel="Vref typical (V)"\n              onChange=');
    source = replacePinned(source, 'value={vrefMax}\n              onChange=', 'value={vrefMax}\n              ariaLabel="Vref maximum (V)"\n              onChange=');
    source = replacePinned(source, 'value={iadjTyp}\n                  onChange=', 'value={iadjTyp}\n                  ariaLabel="Iadj typical (µA)"\n                  onChange=');
    source = replacePinned(source, 'value={iadjMax}\n                  onChange=', 'value={iadjMax}\n                  ariaLabel="Iadj maximum (µA)"\n                  onChange=');
    source = replacePinned(source, 'value={tolMin} readOnly className=', 'value={tolMin} readOnly ariaLabel="Overall tolerance minimum (%)" className=');
    source = replacePinned(source, 'value={tolMax} readOnly className=', 'value={tolMax} readOnly ariaLabel="Overall tolerance maximum (%)" className=');

    source = replacePinned(
        source,
        '  const formCell = (key: keyof RegForm): JSX.Element => (\n    <input\n      className="calc-input"',
        `  const formCellLabel = (key: keyof RegForm): string => {
    switch (key) {
      case 'vrefMin': return 'Vref minimum (V)';
      case 'vrefTyp': return 'Vref typical (V)';
      case 'vrefMax': return 'Vref maximum (V)';
      case 'iadjTyp': return 'Iadj typical (µA)';
      case 'iadjMax': return 'Iadj maximum (µA)';
      default: return 'Regulator parameter';
    }
  };

  const formCell = (key: keyof RegForm): JSX.Element => (
    <input
      aria-label={formCellLabel(key)}
      className="calc-input"`,
    );
    source = replacePinned(source, '<input\n                className="calc-input"\n                style={{ width: 310 }}', '<input\n                aria-label="Name"\n                className="calc-input"\n                style={{ width: 310 }}');
    source = replacePinned(source, '<input\n              className="calc-input"\n              style={{ width: 45 }}', '<input\n              aria-label="Resistor tolerance (%)"\n              className="calc-input"\n              style={{ width: 45 }}');
    source = replacePinned(
        source,
        'className="calc-input ro light"\n              style={{ width: 200, textAlign: \'center\' }}',
        'className="calc-input ro light"\n              aria-label="Power comment"\n              style={{ width: 200, textAlign: \'center\' }}',
    );
    source = replacePinned(
        source,
        '<input\n                className="calc-input"\n                style={{ flex: 1 }}\n                readOnly\n                value={dataFileName}\n                placeholder=""\n              />',
        '<input\n                aria-label="Regulators data file"\n                className="calc-input"\n                style={{ flex: 1 }}\n                readOnly\n                value={dataFileName}\n                placeholder=""\n              />',
    );
    source = replacePinned(
        source,
        '<button type="button" className="calc-btn" onClick={() => fileRef.current?.click()}>',
        '<button type="button" className="calc-btn" aria-label="Browse regulators data file" onClick={() => fileRef.current?.click()}>',
    );
    return source;
}
