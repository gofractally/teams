// Modules supplied by PsiDE's test compiler before it builds the test entry.
declare module "*?raw" {
    const text: string;
    export default text;
}
declare module "*?exists" {
    const present: boolean;
    export default present;
}
