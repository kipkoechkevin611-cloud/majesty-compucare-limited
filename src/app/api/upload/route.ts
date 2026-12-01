import { NextRequest, NextResponse } from 'next/server'
import cloudinary from '@/lib/cloudinary'

export const runtime = 'nodejs'

export async function POST(request: NextRequest) {
  try {
    const formData = await request.formData()
    const file = formData.get('file') as File
    const folder = (formData.get('folder') as string) || 'products'

    if (!file) {
      return NextResponse.json({ error: 'No file provided' }, { status: 400 })
    }

    // Validate file type
    if (!file.type.startsWith('image/')) {
      return NextResponse.json({ error: 'Only image files are allowed' }, { status: 400 })
    }

    // Validate file size (max 5MB)
    const maxSize = 5 * 1024 * 1024 // 5MB
    if (file.size > maxSize) {
      return NextResponse.json({ error: 'File size must be less than 5MB' }, { status: 400 })
    }

    // Validate Cloudinary configuration
    const sanitize = (v?: string) => v?.trim().replace(/^['"]|['"]$/g, '')
    const cloudName = sanitize(process.env.CLOUDINARY_CLOUD_NAME)
    const apiKey = sanitize(process.env.CLOUDINARY_API_KEY)
    const apiSecret = sanitize(process.env.CLOUDINARY_API_SECRET)

    const looksPlaceholder = (s?: string) => !!s && /(your[_-]?cloud[_-]?name|your[_-]?api[_-]?key|your[_-]?api[_-]?secret)/i.test(s)

    if (!cloudName || !apiKey || !apiSecret || looksPlaceholder(cloudName) || looksPlaceholder(apiKey) || looksPlaceholder(apiSecret)) {
      return NextResponse.json({
        error: 'Cloudinary is not configured',
        hint: 'Please set CLOUDINARY_CLOUD_NAME, CLOUDINARY_API_KEY, and CLOUDINARY_API_SECRET in your environment variables. See .env.example for details.'
      }, { status: 500 })
    }

    const bytes = await file.arrayBuffer()
    const buffer = Buffer.from(bytes)

    const result = await new Promise((resolve, reject) => {
      cloudinary.uploader.upload_stream(
        {
          resource_type: 'auto',
          folder,
        },
        (error, result) => {
          if (error) reject(error)
          else resolve(result)
        }
      ).end(buffer)
    })

    return NextResponse.json({ url: (result as any).secure_url })
  } catch (error) {
    console.error('Error uploading image:', error)
    const raw = error as any
    const message = raw?.message || raw?.error?.message || raw?.error || 'Failed to upload image'
    let hint = ''
    const lc = String(message).toLowerCase()
    if (lc.includes('cloud_name is disabled')) {
      hint = 'Your Cloudinary cloud_name is disabled. Verify account status and check CLOUDINARY_CLOUD_NAME/API_KEY/API_SECRET.'
    } else if (lc.includes('unknown api key') || lc.includes('invalid api key')) {
      hint = 'Invalid Cloudinary API key. Verify CLOUDINARY_API_KEY and CLOUDINARY_API_SECRET.'
    } else if (lc.includes('upload preset')) {
      hint = 'Cloudinary upload preset issue. Check your Cloudinary settings.'
    }
    return NextResponse.json({ error: String(message), hint: hint || undefined }, { status: 500 })
  }
}

export async function DELETE(request: NextRequest) {
  try {
    const { url } = await request.json()

    if (!url) {
      return NextResponse.json({ error: 'No URL provided' }, { status: 400 })
    }

    // Extract public ID from Cloudinary URL and delete
    // Cloudinary URL format: https://res.cloudinary.com/cloud_name/image/upload/v1234567890/folder/public_id.jpg
    const urlParts = url.split('/')
    const publicIdWithExt = urlParts[urlParts.length - 1]
    const publicId = publicIdWithExt?.split('.')[0]

    if (!publicId) {
      return NextResponse.json({ error: 'Invalid URL' }, { status: 400 })
    }

    // Try to extract folder from URL if present
    const folderIndex = urlParts.indexOf('upload')
    let folder = 'products'
    if (folderIndex !== -1 && folderIndex + 1 < urlParts.length) {
      const potentialFolder = urlParts[folderIndex + 1]
      if (potentialFolder && !potentialFolder.startsWith('v')) {
        folder = potentialFolder
      }
    }

    await cloudinary.uploader.destroy(`${folder}/${publicId}`)

    return NextResponse.json({ success: true })
  } catch (error) {
    console.error('Error deleting image:', error)
    return NextResponse.json(
      { error: 'Failed to delete image' },
      { status: 500 }
    )
  }
}
