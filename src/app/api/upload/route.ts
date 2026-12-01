import { NextRequest, NextResponse } from 'next/server'
import { put, del } from '@vercel/blob'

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

    // Check if BLOB_READ_WRITE_TOKEN is configured
    if (!process.env.BLOB_READ_WRITE_TOKEN) {
      return NextResponse.json({
        error: 'Vercel Blob is not configured',
        hint: 'Please set BLOB_READ_WRITE_TOKEN in your environment variables. In Vercel, this is automatically configured when you enable Vercel Blob storage. Locally, you need to add it from your Vercel project settings.'
      }, { status: 500 })
    }

    // Generate a unique filename
    const timestamp = Date.now()
    const randomString = Math.random().toString(36).substring(2, 15)
    const extension = file.name.split('.').pop()
    const filename = `${timestamp}-${randomString}.${extension}`
    const pathname = `${folder}/${filename}`

    // Upload to Vercel Blob
    const blob = await put(pathname, file, {
      access: 'public',
    })

    return NextResponse.json({ url: blob.url })
  } catch (error) {
    console.error('Error uploading image:', error)
    const raw = error as any
    const message = raw?.message || raw?.error?.message || raw?.error || 'Failed to upload image'
    let hint = ''
    const lc = String(message).toLowerCase()
    if (lc.includes('blob') || lc.includes('token')) {
      hint = 'Vercel Blob storage is not configured. Enable Vercel Blob in your project settings or add BLOB_READ_WRITE_TOKEN to your environment variables.'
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

    // Extract pathname from URL to delete from Vercel Blob
    // Vercel Blob URL format: https://[account].public.blob.vercel-storage.com/folder/filename.ext
    const urlObj = new URL(url)
    const pathname = urlObj.pathname.substring(1) // Remove leading slash

    if (!pathname) {
      return NextResponse.json({ error: 'Invalid URL' }, { status: 400 })
    }

    // Delete from Vercel Blob
    await del(pathname)

    return NextResponse.json({ success: true })
  } catch (error) {
    console.error('Error deleting image:', error)
    return NextResponse.json(
      { error: 'Failed to delete image' },
      { status: 500 }
    )
  }
}
