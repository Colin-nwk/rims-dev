<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;

class ComplaintRead extends Model
{
    protected $fillable = [
        'complaint_id',
        'reader_type',
        'reader_id',
        'last_read_message_id',
    ];
}
