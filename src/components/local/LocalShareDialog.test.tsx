import { useState } from "react";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { Theme } from "@radix-ui/themes";
import { LocalShareDialog } from "./LocalShareDialog";

vi.mock("goey-toast", () => ({
  gooeyToast: { success: vi.fn(), info: vi.fn() },
}));

function Harness({
  onStop,
  onRename,
}: {
  onStop: () => void;
  onRename: (name: string) => void;
}) {
  const [link, setLink] = useState<string | null>(null);
  const [name, setName] = useState("Guest 123");
  return (
    <MemoryRouter>
      <Theme>
        <LocalShareDialog
          link={link}
          name={name}
          onNameChange={(next) => {
            setName(next);
            onRename(next);
          }}
          onStart={async () => {
            const next = "http://localhost/free?room=abc";
            setLink(next);
            return next;
          }}
          onStop={async () => {
            onStop();
            setLink(null);
          }}
        />
      </Theme>
    </MemoryRouter>
  );
}

it("starts a live session, shares its link, and stops it", async () => {
  Object.assign(navigator, {
    clipboard: { writeText: vi.fn().mockResolvedValue(undefined) },
  });
  const onStop = vi.fn();
  const onRename = vi.fn();
  render(<Harness onStop={onStop} onRename={onRename} />);

  fireEvent.click(screen.getByRole("button", { name: "Share" }));
  expect(
    await screen.findByRole("link", { name: /Create a workspace/ }),
  ).toHaveAttribute("href", "https://sketchflow.online/register?callbackUrl=%2Fworkspaces%2Fnew");
  fireEvent.click(screen.getByRole("button", { name: /Start session/ }));

  expect(
    await screen.findByRole("img", { name: "QR code for the live link" }),
  ).toBeInTheDocument();
  expect(screen.getByLabelText("Link")).toHaveValue(
    "http://localhost/free?room=abc",
  );
  expect(navigator.clipboard.writeText).toHaveBeenCalledWith(
    "http://localhost/free?room=abc",
  );

  fireEvent.change(screen.getByLabelText("Your name"), {
    target: { value: "Ada" },
  });
  expect(onRename).toHaveBeenCalledWith("Ada");

  fireEvent.click(screen.getByRole("button", { name: /Stop session/ }));
  await waitFor(() => expect(onStop).toHaveBeenCalled());
  expect(
    await screen.findByRole("button", { name: /Start session/ }),
  ).toBeInTheDocument();
});
