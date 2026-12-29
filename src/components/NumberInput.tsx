import { useState, type ComponentProps } from "react"

import { Input } from "@/components/ui/input"

type NumberInputProps = Omit<ComponentProps<typeof Input>, "type" | "value" | "onChange" | "onBlur"> & {
  value: number
  onValueChange: (value: number) => void
}

// Shows the text as typed until the field is left, or a lone minus sign would be replaced with 0
export function NumberInput({ value, onValueChange, ...props }: NumberInputProps) {
  const [draft, setDraft] = useState<string | null>(null)

  return (
    <Input
      type="number"
      value={draft ?? value}
      onChange={(e) => {
        setDraft(e.target.value)
        onValueChange(Number(e.target.value))
      }}
      onBlur={() => setDraft(null)}
      {...props}
    />
  )
}
