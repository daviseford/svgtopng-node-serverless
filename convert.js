const { S3 } = require('@aws-sdk/client-s3')
const sharp = require('sharp')
const s3 = new S3()

const Converter = {}

const opts = {
  resize: {
    min_width: 3000,
  },
  src: {
    bucket: 'word-art-svgs',
  },
  dest: {
    bucket: 'word-art-pngs',
  },
}

Converter.getFileName = url => url.substring(url.lastIndexOf('/') + 1)
Converter.convertFilename = filename => filename.replace(/.svg$/g, '.png')

Converter.downloadImage = params => {
  return new Promise((resolve, reject) => {
    console.log('downloadImage start...')
    s3.getObject(params)
      .then(data => data.Body.transformToByteArray())
      .then(resolve)
      .catch(err => reject(err))
  })
}

Converter.resizeImage = (buffer, bg_color) => {
  return new Promise((resolve, reject) => {
    console.log('resizeImage start...')
    if (bg_color) {
      sharp(buffer)
        .resize(opts.resize.min_width, undefined, { fit: 'outside' })
        // .withoutEnlargement()
        // .background(bg_color)
        .flatten({ background: bg_color })
        .rotate(90)
        .toBuffer((err, buffer, info) => (err ? reject(err) : resolve(buffer)))
    } else {
      sharp(buffer)
        .resize(opts.resize.min_width, undefined, { fit: 'outside' })
        // .withoutEnlargement()
        .rotate(90)
        .toBuffer((err, buffer, info) => (err ? reject(err) : resolve(buffer)))
    }
  })
}

Converter.uploadImage = (buffer, filename) => {
  return new Promise((resolve, reject) => {
    console.log('uploadImage start...')
    const params = {
      Bucket: opts.dest.bucket,
      Key: filename,
      Body: buffer,
      ContentType: 'image/png',
      StorageClass: 'REDUCED_REDUNDANCY',
      ACL: 'public-read',
    }

    const Location = `https://${params.Bucket}.s3.amazonaws.com/${encodeURIComponent(filename)}`
    s3.putObject(params, err => (err ? reject(err) : resolve({ Location })))
  })
}

Converter.execute = async (image_url, bg_color = null) => {
  try {
    console.log(image_url, bg_color)
    const src_filename = Converter.getFileName(image_url)
    const dest_filename = Converter.convertFilename(src_filename)
    const src_buffer = await Converter.downloadImage({
      Bucket: opts.src.bucket,
      Key: Converter.getFileName(image_url),
    })
    const dest_buffer = await Converter.resizeImage(src_buffer, bg_color)
    const result = await Converter.uploadImage(dest_buffer, dest_filename)
    return result
  } catch (e) {
    console.error(e)
    return e
  }
}

// Uncomment to test locally
// Converter.execute('https://s3.amazonaws.com/word-art-svgs/2134198821169.svg', '#000')
//     .then(r => console.log(r))
//     .catch(e => console.log(e))

module.exports.convert = (event, context, callback) => {
  const data = JSON.parse(event.body) || {}
  const src_url = data.url || ''
  const bg_color = data.bg_color || null

  Converter.execute(src_url, bg_color).then(res => {
    const response = {
      statusCode: 200,
      headers: {
        'Access-Control-Allow-Origin': '*',
        'Access-Control-Allow-Credentials': true,
      },
      body: JSON.stringify({
        message: 'Your .png file was successfully generated',
        input_params: data,
        svg_url: src_url,
        png_url: res.Location,
      }),
    }
    return callback(null, response)
  })
}
