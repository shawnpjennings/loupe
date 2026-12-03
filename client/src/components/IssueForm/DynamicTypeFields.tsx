import { formLabelClass, formTextareaClass } from '../../lib/formStyles';
import { TYPE_FIELD_CONFIG, type IssueType } from './typeFields';

interface DynamicTypeFieldsProps {
  issueType: IssueType;
  fields: Record<string, string>;
  onChange: (key: string, value: string) => void;
}

export function DynamicTypeFields({ issueType, fields, onChange }: DynamicTypeFieldsProps) {
  const defs = TYPE_FIELD_CONFIG[issueType];

  return (
    <div className="flex flex-col gap-3" data-testid="dynamic-type-fields">
      {defs.map((def) => (
        <div key={def.key}>
          <label className={formLabelClass}>{def.label}</label>
          <textarea
            value={fields[def.key] ?? ''}
            onChange={(e) => onChange(def.key, e.target.value)}
            placeholder={`${def.label}…`}
            rows={def.rows}
            className={formTextareaClass}
            data-testid={def.target === 'ac' ? 'acceptance-criteria' : `type-field-${def.key}`}
          />
        </div>
      ))}
    </div>
  );
}
