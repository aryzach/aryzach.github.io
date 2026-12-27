export const HARDWARE_ROLE = "Founding Hardware Engineer";
export const applicationQuestions = [
  {
    name: "built",
    label: "What's the most impressive thing you've personally built?",
  },
  {
    name: "solved",
    label: "What's the hardest problem you've independently solved?",
  },
  {
    name: "interest",
    label: "Why does this particular opportunity interest you?",
  },
] as const;
export type HardwareApplication = {
  name: string;
  phone: string;
  email: string;
  work_url: string;
  built: string;
  solved: string;
  interest: string;
};
export function validateHardwareApplication(
  input: unknown,
): HardwareApplication {
  if (!input || typeof input !== "object" || Array.isArray(input))
    throw Error("Please complete the application.");
  const data = input as Record<string, unknown>;
  const value = (field: string, max: number) => {
    if (
      typeof data[field] !== "string" ||
      !(data[field] as string).trim() ||
      (data[field] as string).trim().length > max
    )
      throw Error(
        `Please complete ${field === "work_url" ? "the work link" : field} (maximum ${max} characters).`,
      );
    return (data[field] as string).trim();
  };
  const application = {
    name: value("name", 160),
    phone: value("phone", 60),
    email: value("email", 254),
    work_url: value("work_url", 2048),
    built: value("built", 5000),
    solved: value("solved", 5000),
    interest: value("interest", 5000),
  };
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(application.email))
    throw Error("Enter a valid email address.");
  if (
    !/^[+\d\s().-]+$/.test(application.phone) ||
    !/^\d{7,15}$/.test(application.phone.replace(/\D/g, ""))
  )
    throw Error(
      "Enter a valid phone number, including your country code if outside the US.",
    );
  let url: URL;
  try {
    url = new URL(application.work_url);
  } catch {
    throw Error(
      "Enter a complete work link starting with https:// or http://.",
    );
  }
  if (
    !["https:", "http:"].includes(url.protocol) ||
    url.username ||
    url.password
  )
    throw Error(
      "Enter a public https:// or http:// work link without login credentials.",
    );
  return application;
}
