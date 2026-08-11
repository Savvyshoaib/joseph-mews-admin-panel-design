import * as React from "react";
import { format, isValid, parse } from "date-fns";
import { Calendar as CalendarIcon } from "lucide-react";

import { Button } from "@/components/ui/button";
import { Calendar } from "@/components/ui/calendar";
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover";
import { toDateInputValue } from "@/lib/format";
import { cn } from "@/lib/utils";

const API_DATE = "yyyy-MM-dd";
const DISPLAY_DATE = "dd MMM yyyy";

function parseApiDate(value: string | null | undefined): Date | undefined {
  const normalized = toDateInputValue(value);
  if (!normalized) return undefined;
  const parsed = parse(normalized, API_DATE, new Date());
  return isValid(parsed) ? parsed : undefined;
}

type DatePickerProps = {
  value?: string | null;
  onChange: (value: string) => void;
  disabled?: boolean;
  placeholder?: string;
  className?: string;
  id?: string;
  allowClear?: boolean;
};

function DatePicker({
  value,
  onChange,
  disabled = false,
  placeholder = "Pick a date",
  className,
  id,
  allowClear = false,
}: DatePickerProps) {
  const [open, setOpen] = React.useState(false);
  const selected = parseApiDate(value);

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <Button
          id={id}
          type="button"
          variant="outline"
          disabled={disabled}
          data-empty={!selected}
          className={cn(
            "h-10 w-full justify-start gap-2 px-3 py-2 text-left font-normal shadow-xs md:h-9 md:py-1 md:text-sm",
            "dark:bg-input/30 border-input bg-transparent hover:bg-accent/40",
            "data-[empty=true]:text-muted-foreground",
            "focus-visible:border-ring focus-visible:ring-ring/50 focus-visible:ring-[3px]",
            className,
          )}
        >
          <CalendarIcon className="size-4 shrink-0 text-muted-foreground" />
          <span className="truncate">
            {selected ? format(selected, DISPLAY_DATE) : placeholder}
          </span>
        </Button>
      </PopoverTrigger>
      <PopoverContent
        align="start"
        className="w-auto border-border bg-background p-0 shadow-lg"
      >
        <Calendar
          mode="single"
          selected={selected}
          defaultMonth={selected}
          onSelect={(date) => {
            if (!date) {
              if (allowClear) onChange("");
              return;
            }
            onChange(format(date, API_DATE));
            setOpen(false);
          }}
        />
        {allowClear && selected ? (
          <div className="border-t border-border p-2">
            <Button
              type="button"
              variant="ghost"
              size="sm"
              className="h-8 w-full text-muted-foreground"
              onClick={() => {
                onChange("");
                setOpen(false);
              }}
            >
              Clear date
            </Button>
          </div>
        ) : null}
      </PopoverContent>
    </Popover>
  );
}

export { DatePicker };
