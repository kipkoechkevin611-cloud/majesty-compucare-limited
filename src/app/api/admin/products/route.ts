import { NextRequest, NextResponse } from 'next/server'
import { getServerSession } from 'next-auth'
import { authOptions } from '@/lib/auth'
import { prisma } from '@/lib/prisma'

// GET /api/admin/products - List all products
export async function GET(request: NextRequest) {
  try {
    const session = await getServerSession(authOptions)
    
    // Verify user is authenticated and has admin role
    if (!session?.user || session.user.role !== 'ADMIN') {
      return NextResponse.json(
        { error: 'Unauthorized' },
        { status: 401 }
      )
    }
    
    const searchParams = request.nextUrl.searchParams
    const search = searchParams.get('search') || ''
    const category = searchParams.get('category') || ''
    const status = searchParams.get('status') || ''
    const page = parseInt(searchParams.get('page') || '1')
    const limit = parseInt(searchParams.get('limit') || '10')
    const skip = (page - 1) * limit

    const where: any = {}

    if (search) {
      where.OR = [
        { name: { contains: search, mode: 'insensitive' } },
        { description: { contains: search, mode: 'insensitive' } },
        { sku: { contains: search, mode: 'insensitive' } },
      ]
    }

    if (category) {
      where.categoryId = category
    }

    if (status) {
      where.status = status
    }

    const [products, total] = await Promise.all([
      prisma.product.findMany({
        where,
        include: {
          category: true,
        },
        skip,
        take: limit,
        orderBy: { createdAt: 'desc' },
      }),
      prisma.product.count({ where }),
    ])

    return NextResponse.json({
      products,
      pagination: {
        total,
        page,
        limit,
        totalPages: Math.ceil((total || 0) / limit),
      },
    })
  } catch (error) {
    console.error('Error fetching products:', error)
    return NextResponse.json(
      { error: 'Failed to fetch products' },
      { status: 500 }
    )
  }
}

// POST /api/admin/products - Create a new product
export async function POST(request: NextRequest) {
  try {
    const session = await getServerSession(authOptions)
    
    // Verify user is authenticated and has admin role
    if (!session?.user || session.user.role !== 'ADMIN') {
      return NextResponse.json(
        { error: 'Unauthorized' },
        { status: 401 }
      )
    }
    
    const body = await request.json()

    console.log('Product creation request body:', JSON.stringify(body, null, 2))

    // Validate required fields
    if (!body.name || !body.description || !body.price || !body.categoryId) {
      console.error('Missing required fields:', { name: !!body.name, description: !!body.description, price: !!body.price, categoryId: !!body.categoryId })
      return NextResponse.json(
        { error: 'Missing required fields: name, description, price, categoryId' },
        { status: 400 }
      )
    }

    // Validate field types and values
    if (typeof body.name !== 'string' || body.name.length < 3 || body.name.length > 200) {
      return NextResponse.json(
        { error: 'Name must be between 3 and 200 characters' },
        { status: 400 }
      )
    }

    if (typeof body.description !== 'string' || body.description.length < 10) {
      return NextResponse.json(
        { error: 'Description must be at least 10 characters' },
        { status: 400 }
      )
    }

    // Validate images array if provided
    if (body.images && !Array.isArray(body.images)) {
      return NextResponse.json(
        { error: 'Images must be an array of URLs' },
        { status: 400 }
      )
    }

    if (body.images && body.images.length > 0) {
      for (const imgUrl of body.images) {
        if (typeof imgUrl !== 'string' || !imgUrl.startsWith('http')) {
          return NextResponse.json(
            { error: 'Each image must be a valid URL' },
            { status: 400 }
          )
        }
      }
    }

    const price = parseFloat(body.price)
    if (isNaN(price) || price < 0) {
      return NextResponse.json(
        { error: 'Price must be a valid positive number' },
        { status: 400 }
      )
    }

    if (body.salePrice) {
      const salePrice = parseFloat(body.salePrice)
      if (isNaN(salePrice) || salePrice < 0) {
        return NextResponse.json(
          { error: 'Sale price must be a valid positive number' },
          { status: 400 }
        )
      }
    }

    if (body.stock !== undefined) {
      const stock = parseInt(body.stock)
      if (isNaN(stock) || stock < 0) {
        return NextResponse.json(
          { error: 'Stock must be a valid non-negative number' },
          { status: 400 }
        )
      }
    }

    if (!['ACTIVE', 'DRAFT', 'OUT_OF_STOCK'].includes(body.status)) {
      return NextResponse.json(
        { error: 'Invalid status. Must be ACTIVE, DRAFT, or OUT_OF_STOCK' },
        { status: 400 }
      )
    }

    // Generate slug from name
    const slug = body.name
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/(^-|-$)/g, '')

    console.log('Attempting to create product with categoryId:', body.categoryId)

    const product = await prisma.product.create({
      data: {
        name: body.name,
        slug,
        description: body.description,
        shortDescription: body.shortDescription || null,
        longDescription: body.longDescription || null,
        categoryId: body.categoryId,
        brand: body.brand || null,
        price,
        salePrice: body.salePrice ? parseFloat(body.salePrice) : null,
        stock: body.stock ? parseInt(body.stock) : 0,
        sku: body.sku || null,
        images: body.images || [],
        featured: body.featured || false,
        status: body.status || 'ACTIVE',
        specifications: body.specifications || null,
        warrantyInfo: body.warrantyInfo || null,
        whatsIncluded: body.whatsIncluded || [],
        useCases: body.useCases || [],
        compatibility: body.compatibility || null,
        idealFor: body.idealFor || [],
      },
      include: {
        category: true,
      },
    })

    console.log('Product created successfully:', product.id, product.name)
    return NextResponse.json(product, { status: 201 })
  } catch (error: any) {
    console.error('Error creating product:', error)
    console.error('Error details:', {
      message: error.message,
      code: error.code,
      meta: error.meta,
      stack: error.stack
    })

    if (error.code === 'P2002') {
      return NextResponse.json(
        { error: 'Product with this slug or SKU already exists' },
        { status: 409 }
      )
    }

    if (error.code === 'P2025') {
      return NextResponse.json(
        { error: 'Category not found. Please select a valid category.' },
        { status: 400 }
      )
    }

    if (error.code === 'P2003') {
      return NextResponse.json(
        { error: 'Foreign key constraint failed. Invalid category ID.' },
        { status: 400 }
      )
    }

    return NextResponse.json(
      { error: error.message || 'Failed to create product', details: error.code ? `Code: ${error.code}` : undefined },
      { status: 500 }
    )
  }
}

