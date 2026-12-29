//! Local check before a caller sends, stores or seals an image.
//! Veil owns decoding, model policy and rejection of unsupported formats.
use psibase_client_plugin::{Error, Remote, Result};

pub const MAX_IMAGE: usize = 16 << 20;
pub async fn check_image(bytes: Vec<u8>) -> Result<()> {
    if bytes.is_empty() || bytes.len() > MAX_IMAGE {
        return Err(Error::new("Veil needs a nonempty image of at most 16 MiB."));
    }
    let unavailable = || Error::new("Veil could not check this image. The image was not sent.");
    let reply = Remote::new("veil")
        .call_raw("check", bytes)
        .await
        .map_err(|_| unavailable())?;
    match reply.as_slice() {
        [1] => Ok(()),
        [0] => Err(Error::new(
            "Veil blocked this image. Choose a different image.",
        )),
        _ => Err(unavailable()),
    }
}
