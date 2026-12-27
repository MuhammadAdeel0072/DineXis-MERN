/** The areas we deliver to, grouped by zone. */
const AreaSelect = ({ id, zones, value, onChange, required = false, invalid = false, describedBy }) => {
  const known = zones.some((zone) => zone.areas.includes(value));
  return (
    <select id={id} required={required} aria-invalid={invalid} aria-describedby={describedBy} value={known ? value : ''} onChange={(e) => onChange(e.target.value)} className="dx-input">
      <option value="">Choose your area</option>
      {zones.map((zone) => (
        <optgroup key={zone._id} label={zone.isOpen ? zone.name : `${zone.name} (closed now)`}>
          {zone.areas.map((area) => <option key={area} value={area}>{area}</option>)}
        </optgroup>
      ))}
    </select>
  );
};

export default AreaSelect;
