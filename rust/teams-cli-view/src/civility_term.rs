pub use ::civility_term::key;

pub fn text(value: &str, author: &str, scope: &str, item: &str) -> String {
    ::civility_term::text(value, author, scope, item, crate::redraw)
}
