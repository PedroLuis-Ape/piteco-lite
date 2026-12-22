import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { LITE_LANGUAGES, languageLabel } from "./languageOptions";

export interface LanguagePickerProps {
  /** Of the field, so a <Label htmlFor> names it. */
  id: string;
  value: string;
  onChange: (code: string) => void;
  disabled?: boolean;
}

export function LanguagePicker({ id, value, onChange, disabled }: LanguagePickerProps) {
  const known = LITE_LANGUAGES.some((l) => l.code === value);
  return (
    <Select value={value} onValueChange={onChange} disabled={disabled}>
      <SelectTrigger id={id} className="min-h-11 w-full">
        <SelectValue />
      </SelectTrigger>
      <SelectContent>
        {!known && <SelectItem value={value}>{languageLabel(value)}</SelectItem>}
        {LITE_LANGUAGES.map((l) => (
          <SelectItem key={l.code} value={l.code}>{l.label}</SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}
