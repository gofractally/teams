import { createMock, type Sample } from "../data/mock.ts";
import { startPage } from "../ui/app.ts";

declare global {
    interface Window {
        TeamsData: Sample;
        TeamsPage: ReturnType<typeof startPage>;
    }
}
window.TeamsData = createMock();
window.TeamsPage = startPage(window, document, window.TeamsData);
